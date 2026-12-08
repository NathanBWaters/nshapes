/**
 * Studio-Grade Shared Three.js 2D-Cel Toon Renderer for All 80 NShapes 3D Enemies (v0.1.289 Aesthetic).
 *
 * Visual language parity with `axolotlToonRenderer.ts` & `cosmetic3DManager.ts`:
 *   - Bold crisp `#231A16` (`MOCHI_INK`) inverted-hull outlines (`outlinePx: 6.2`, baked SmoothNormal
 *     vertex color RGB swizzled from Blender Z-up + per-vertex outline weight in vertex color A).
 *   - `aOutlineWeight = 0` on eyes, pupils, irises, catchlights, brows, scars & interior markings so
 *     facial details stay razor-sharp 2D with zero dark-ink haloing or z-fighting.
 *   - Pure flat 2D storybook colors (`THREE.NoToneMapping`, `THREE.SRGBColorSpace`, zero PBR clearcoat).
 *   - Ultra-clean single-band `fwidth(ndl)` anti-aliased 2-tone cel shading in view space
 *     (`lightDir = normalize(-0.34, 0.72, 0.60)`) with hue- & saturation-preserving HSL shadows.
 *   - Semantic material roles (`Mat_EyeWhite`, `Mat_EyePupil`, `Mat_EyeIris`, `Mat_EyeHighlight`,
 *     `Mat_Ink`, `Mat_Blush`, `Mat_Glow`, `Mat_Glow2`, `Mat_Primary`, `Mat_PrimaryDark`, `Mat_Secondary`,
 *     `Mat_Accent`, `Mat_Belly`, `Mat_Armor`, `Mat_Bone`, `Mat_Wing`, `Mat_Dark`, `Mat_Detail`, `Mat_Detail2`)
 *     plus automatic cel shading for any custom hex-colored Blender material and per-enemy
 *     `paletteOverrides` recoloring at load time!
 *   - Telephoto 18° 2D-illustration camera lens (`FOV = 18°`, `z = 6.74 / zoom`) + crisp flat 2D
 *     oval floor shadow (`#3B281E`, `fwidth`-AA edge, smaller & softer under hovering enemies).
 *   - Mobile WebGL2 resilience (`createResilientWebGLContext`, `fetchGlbArrayBuffer`,
 *     `buildSmoothNormalArrays`, `buildFallbackUvArray`) + zero GPU leaks on swap/dispose.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  getEnemy3DProfile,
  type Enemy3DClipId,
  type Enemy3DProfile,
  type EnemyMaterialRole,
} from './enemy3DProfiles';
import {
  buildFallbackUvArray,
  buildSmoothNormalArrays,
  createResilientWebGLContext,
  fetchGlbArrayBuffer,
  type ResilientWebGLOptions,
} from './webglResilience';

export type { Enemy3DClipId, Enemy3DProfile, EnemyMaterialRole };

export const MOCHI_INK = '#231A16';

export interface EnemyToonStyleConfig {
  outlinePx: number;
  showOutlines: boolean;
  wireframe: boolean;
  showGroundShadow: boolean;
  backgroundHex: string;
  /** Render via OrthographicCamera -> 512x512 FBO + 12-tap GLSL die-cut cardstock border, paper grain & 12 FPS stepped animation. */
  paperCutout?: boolean;
}

export const DEFAULT_ENEMY_TOON_STYLE: EnemyToonStyleConfig = {
  outlinePx: 6.2,
  showOutlines: true,
  wireframe: false,
  showGroundShadow: true,
  backgroundHex: '#F4ECDA',
  paperCutout: false,
};

const ENEMY_PAPER_ANIM_STEP_SEC = 1 / 12;
const ENEMY_PAPER_FBO_SIZE = 512;

export interface Enemy3DTelemetry {
  triangles: number;
  vertices: number;
  bones: number;
  clips: string[];
  drawCalls: number;
}

// ============================================================================
// MATERIAL ROLE CLASSIFICATION & HUE-PRESERVING 2D CEL SHADING MATH
// ============================================================================

const UNLIT_FLAT_ROLES = new Set<string>([
  'Mat_EyeWhite',
  'Mat_EyePupil',
  'Mat_EyeIris',
  'Mat_EyeHighlight',
  'Mat_Ink',
  'Mat_Blush',
]);

const GLOW_ROLES = new Set<string>(['Mat_Glow', 'Mat_Glow2']);

const ALWAYS_NO_OUTLINE_ROLES = new Set<string>([
  'Mat_EyePupil',
  'Mat_EyeIris',
  'Mat_EyeHighlight',
  'Mat_Ink',
  'Mat_Blush',
]);

const LIGHT_DIR = new THREE.Vector3(-0.34, 0.72, 0.60).normalize();

function normalizeRoleName(rawName: string | undefined): string {
  if (!rawName) return 'Mat_Primary';
  return rawName.replace(/\.\d+$/, '');
}

function isUnlitRole(role: string): boolean {
  return (
    UNLIT_FLAT_ROLES.has(role) ||
    GLOW_ROLES.has(role) ||
    role.endsWith('_Unlit') ||
    role.endsWith('_Glow')
  );
}

function isGlowRole(role: string): boolean {
  return GLOW_ROLES.has(role) || role.endsWith('_Glow');
}

function resolveRoleLayering(role: string): {
  renderOrder: number;
  polygonOffset: boolean;
  polygonOffsetFactor: number;
} {
  if (role === 'Mat_EyePupil' || role === 'Mat_EyeHighlight' || role === 'Mat_Ink') {
    return { renderOrder: 8, polygonOffset: true, polygonOffsetFactor: -6 };
  }
  if (role === 'Mat_EyeIris') {
    return { renderOrder: 7, polygonOffset: true, polygonOffsetFactor: -4 };
  }
  if (role === 'Mat_EyeWhite' || role === 'Mat_Blush' || isGlowRole(role)) {
    return { renderOrder: 6, polygonOffset: true, polygonOffsetFactor: -2 };
  }
  return { renderOrder: 2, polygonOffset: false, polygonOffsetFactor: 0 };
}

/**
 * Computes a crisp, hue- and saturation-preserving 2D storybook cel shadow color
 * directly in Three.js working color space (zero muddy grey-brown mixing).
 */
export function computeCelShadowColor(base: THREE.Color): THREE.Color {
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  const isNearWhite = hsl.l > 0.84 && hsl.s < 0.08;
  const h = isNearWhite ? 0.08 : hsl.h;
  const s = isNearWhite ? 0.14 : Math.min(1, hsl.s * 1.14);
  const l =
    hsl.l < 0.12
      ? Math.max(0.015, hsl.l * 0.58)
      : Math.max(0.04, hsl.l * 0.78 - 0.025);
  return new THREE.Color().setHSL(h, s, l);
}

// ============================================================================
// 2D STORYBOOK CEL SHADER (WORKS SEAMLESSLY FOR SKINNED & RIGID MESHES!)
// ============================================================================

const ENEMY_TOON_VERT = /* glsl */ `
  #include <common>
  #include <uv_pars_vertex>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>

  varying vec3 vViewNormal;
  varying vec2 vUvCoord;

  vec3 safeNormalize(vec3 v) {
    float l = length(v);
    return l > 0.0001 ? v / l : vec3(0.0, 1.0, 0.0);
  }

  void main() {
    #include <uv_vertex>
    vUvCoord = uv;

    #include <beginnormal_vertex>
    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>

    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>

    vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    vViewNormal = safeNormalize(normalMatrix * objectNormal);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const ENEMY_TOON_FRAG = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uShadowColor;
  uniform vec3 uLightDir;
  uniform float uShadowThreshold;
  uniform float uUnlit;
  uniform float uUseMap;
  uniform float uAlpha;
  uniform sampler2D uMap;

  varying vec3 vViewNormal;
  varying vec2 vUvCoord;

  vec3 safeNormalize(vec3 v) {
    float l = length(v);
    return l > 0.0001 ? v / l : vec3(0.0, 1.0, 0.0);
  }

  void main() {
    vec3 baseCol = uBaseColor;
    vec3 shadCol = uShadowColor;
    if (uUseMap > 0.5) {
      vec3 texCol = texture2D(uMap, vUvCoord).rgb;
      baseCol = texCol;
      vec3 ratio = clamp(uShadowColor / max(uBaseColor, vec3(0.05)), vec3(0.58), vec3(0.95));
      shadCol = texCol * ratio;
    }

    vec3 col;
    if (uUnlit > 0.5) {
      // Pure flat 2D storybook fill (eyes, pupils, blush, ink markings, glowing runes/cores!)
      col = baseCol;
    } else {
      vec3 N = safeNormalize(vViewNormal);
      vec3 L = safeNormalize(uLightDir);
      float ndl = dot(N, L);
      // Resolution-independent vector-anti-aliased single-band 2-tone cel split
      float aa = max(fwidth(ndl) * 1.15, 0.014);
      float litMask = smoothstep(uShadowThreshold - aa, uShadowThreshold + aa, ndl);
      col = mix(shadCol, baseCol, litMask);
    }

    gl_FragColor = vec4(col, uAlpha);
    #include <colorspace_fragment>
  }
`;

// ============================================================================
// SMOOTH-NORMAL + PER-VERTEX WEIGHT MASKED INVERTED-HULL INK OUTLINE SHADER
// ============================================================================

const ENEMY_OUTLINE_VERT = /* glsl */ `
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>

  attribute vec3 aSmoothNormal;
  attribute float aOutlineWeight;

  uniform float uOutlineWidth;
  uniform vec2 uResolution;
  uniform float uScaleBias;
  uniform float uDepthBias;

  varying float vOutlineWeight;

  vec3 safeNormalize(vec3 v) {
    float l = length(v);
    return l > 0.0001 ? v / l : vec3(0.0, 1.0, 0.0);
  }

  void main() {
    vOutlineWeight = aOutlineWeight;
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
    clipPos.z += uDepthBias * clipPos.w;

    gl_Position = clipPos;
  }
`;

const ENEMY_OUTLINE_FRAG = /* glsl */ `
  uniform vec3 uOutlineColor;
  varying float vOutlineWeight;

  void main() {
    if (vOutlineWeight < 0.05) discard;
    gl_FragColor = vec4(uOutlineColor, 1.0);
    #include <colorspace_fragment>
  }
`;

const ENEMY_PAPER_CUTOUT_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const ENEMY_PAPER_CUTOUT_FRAG = /* glsl */ `
  uniform sampler2D uSceneTex;
  uniform float uOutlineRadius;
  uniform float uAspect;
  uniform vec3 uPaperColor;
  uniform vec3 uRimEdgeColor;
  uniform vec3 uShadowColor;
  uniform float uShadowAlpha;
  uniform vec2 uShadowOffset;
  uniform vec3 uBgColor;
  uniform float uHasOpaqueBg;
  uniform float uGrainStrength;

  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float paperFiberGrain(vec2 uv) {
    float pulp = valueNoise(uv * 220.0) * 0.55 + valueNoise(uv * 95.0) * 0.45;
    float fiberA = valueNoise(vec2(uv.x * 160.0 + uv.y * 28.0, uv.y * 36.0));
    float fiberB = valueNoise(vec2(uv.x * 38.0, uv.y * 155.0 - uv.x * 24.0));
    float combined = pulp * 0.55 + (fiberA + fiberB) * 0.225;
    return (combined - 0.5) * 2.0;
  }

  void main() {
    vec4 center = texture2D(uSceneTex, vUv);
    float grain = paperFiberGrain(vUv);

    vec3 charCol = clamp(
      center.rgb * (vec3(1.0) + vec3(1.0, 0.96, 0.88) * (grain * uGrainStrength)),
      0.0,
      1.0
    );
    float charA = clamp(center.a, 0.0, 1.0);

    vec2 aspectScale = vec2(1.0 / max(uAspect, 0.25), 1.0);
    float maxNeighborA = 0.0;
    float outerRingSum = 0.0;
    for (int i = 0; i < 12; i++) {
      float ang = float(i) * 0.52359878;
      vec2 dir = vec2(cos(ang), sin(ang)) * aspectScale;
      vec2 uvOuter = clamp(vUv + dir * uOutlineRadius, vec2(0.0), vec2(1.0));
      vec2 uvInner = clamp(vUv + dir * (uOutlineRadius * 0.52), vec2(0.0), vec2(1.0));
      float aOuter = texture2D(uSceneTex, uvOuter).a;
      float aInner = texture2D(uSceneTex, uvInner).a;
      maxNeighborA = max(maxNeighborA, max(aOuter, aInner));
      outerRingSum += aOuter;
    }

    float borderMask = smoothstep(0.28, 0.42, maxNeighborA);
    float outerEdgeTint = (1.0 - smoothstep(1.2, 4.2, outerRingSum)) * 0.16;
    vec3 paperCol = mix(uPaperColor, uRimEdgeColor, outerEdgeTint);
    paperCol = clamp(
      paperCol * (vec3(1.0) + vec3(1.0, 0.97, 0.90) * (grain * uGrainStrength * 0.65)),
      0.0,
      1.0
    );

    vec2 shadowUv = vUv + uShadowOffset * aspectScale;
    float shadowSum = texture2D(uSceneTex, clamp(shadowUv, vec2(0.0), vec2(1.0))).a * 0.30;
    float shadowR = uOutlineRadius * 1.18;
    for (int j = 0; j < 6; j++) {
      float ang = float(j) * 1.04719755 + 0.26;
      vec2 sUv = clamp(shadowUv + vec2(cos(ang), sin(ang)) * aspectScale * shadowR, vec2(0.0), vec2(1.0));
      shadowSum += texture2D(uSceneTex, sUv).a * (0.70 / 6.0);
    }
    float dropShadowA = smoothstep(0.04, 0.58, shadowSum) * uShadowAlpha;

    float fgA = borderMask + dropShadowA * (1.0 - borderMask);
    vec3 fgCol = fgA > 0.0001
      ? (paperCol * borderMask + uShadowColor * dropShadowA * (1.0 - borderMask)) / fgA
      : vec3(0.0);

    float outA = charA + fgA * (1.0 - charA);
    vec3 outCol = outA > 0.0001
      ? (charCol * charA + fgCol * fgA * (1.0 - charA)) / outA
      : vec3(0.0);

    if (uHasOpaqueBg > 0.5) {
      vec3 finalCol = mix(uBgColor, outCol, outA);
      gl_FragColor = vec4(finalCol, 1.0);
    } else {
      if (outA < 0.002) discard;
      gl_FragColor = vec4(outCol, outA);
    }
    #include <colorspace_fragment>
  }
`;

function ensureGeometryHasUv(geometry: THREE.BufferGeometry): void {
  if (geometry.attributes.uv) return;
  const posAttr = geometry.attributes.position;
  if (!posAttr) return;
  geometry.setAttribute('uv', new THREE.BufferAttribute(buildFallbackUvArray(posAttr.count), 2));
}

function createFallbackWhiteTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(
    new Uint8Array([255, 255, 255, 255]),
    1,
    1,
    THREE.RGBAFormat
  );
  tex.needsUpdate = true;
  return tex;
}

function attachEnemySmoothNormal(geometry: THREE.BufferGeometry): number {
  const posAttr = geometry.attributes.position;
  const { smoothArr, weightArr, maxWeight } = buildSmoothNormalArrays(
    posAttr.count,
    geometry.attributes.color as THREE.BufferAttribute | undefined,
    geometry.attributes.normal as THREE.BufferAttribute | undefined,
    true
  );
  geometry.setAttribute('aSmoothNormal', new THREE.BufferAttribute(smoothArr, 3));
  geometry.setAttribute('aOutlineWeight', new THREE.BufferAttribute(weightArr, 1));
  return maxWeight;
}

// ============================================================================
// ENEMY TOON CONTROLLER
// ============================================================================

export class EnemyToonController {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly rootGroup: THREE.Group;

  private profile: Enemy3DProfile;
  private activeModel: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private activeClip: Enemy3DClipId = 'neutral';

  private celMaterials: THREE.ShaderMaterial[] = [];
  private outlineMaterials: THREE.ShaderMaterial[] = [];
  private outlineMeshes: THREE.Mesh[] = [];
  private groundShadow: THREE.Mesh;
  private groundShadowMat: THREE.ShaderMaterial;

  private style: EnemyToonStyleConfig;
  private yawRad = 0;
  private pitchRad = 0;
  private zoom = 1.0;
  private disposed = false;
  private contextLost = false;
  private loadSeq = 0;
  private readonly hasAlpha: boolean;
  private readonly maxAnisotropy: number;
  private readonly fallbackWhiteTexture: THREE.DataTexture;

  private paperFbo: THREE.WebGLRenderTarget | null = null;
  private orthoCamera: THREE.OrthographicCamera | null = null;
  private paperPostScene: THREE.Scene | null = null;
  private paperPostCamera: THREE.OrthographicCamera | null = null;
  private paperPostQuadGeo: THREE.PlaneGeometry | null = null;
  private paperPostMat: THREE.ShaderMaterial | null = null;
  private paperPostMesh: THREE.Mesh | null = null;
  private mixerAccumSec = 0;
  private mixerNeedsImmediateStep = true;
  private readonly tmpClearColor = new THREE.Color();
  private readonly tmpFboRes = new THREE.Vector2(ENEMY_PAPER_FBO_SIZE, ENEMY_PAPER_FBO_SIZE);
  private readonly tmpScreenRes = new THREE.Vector2(ENEMY_PAPER_FBO_SIZE, ENEMY_PAPER_FBO_SIZE);

  public telemetry: Enemy3DTelemetry = {
    triangles: 0,
    vertices: 0,
    bones: 0,
    clips: [],
    drawCalls: 0,
  };

  constructor(
    canvas: HTMLCanvasElement,
    initialStyle?: Partial<EnemyToonStyleConfig>,
    enemyNameOrProfile: string | Enemy3DProfile = 'Training Dummy',
    rendererOptions?: ResilientWebGLOptions
  ) {
    this.profile =
      typeof enemyNameOrProfile === 'string'
        ? getEnemy3DProfile(enemyNameOrProfile)
        : enemyNameOrProfile;
    this.style = { ...DEFAULT_ENEMY_TOON_STYLE, ...initialStyle };

    const webgl = createResilientWebGLContext(canvas, {
      preserveDrawingBuffer: rendererOptions?.preserveDrawingBuffer ?? false,
    });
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
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.maxAnisotropy = Math.max(
      1,
      Math.min(4, this.renderer.capabilities?.getMaxAnisotropy?.() || 1)
    );
    this.fallbackWhiteTexture = createFallbackWhiteTexture();

    this.scene = new THREE.Scene();
    this.applyBackground();

    // Telephoto 18° 2D-illustration camera lens matching playable fighters
    this.camera = new THREE.PerspectiveCamera(18, 1, 0.1, 45);
    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);

    // Crisp flat 2D oval floor shadow (`#3B281E`, `fwidth`-AA edge, smaller/softer for hoverers)
    const shadowGeo = new THREE.PlaneGeometry(1.16, 0.68);
    shadowGeo.rotateX(-Math.PI / 2);
    this.groundShadowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uColor: { value: new THREE.Color('#3B281E') },
        uOpacity: { value: 0.18 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float d = length((vUv - vec2(0.5)) * 2.0);
          float aa = max(fwidth(d) * 1.5, 0.04);
          float alpha = (1.0 - smoothstep(0.92 - aa, 1.0, d)) * uOpacity;
          if (alpha < 0.002) discard;
          gl_FragColor = vec4(uColor, alpha);
          #include <colorspace_fragment>
        }
      `,
    });
    this.groundShadow = new THREE.Mesh(shadowGeo, this.groundShadowMat);
    this.groundShadow.position.set(0, 0.001, 0);
    this.groundShadow.renderOrder = 0;
    this.groundShadow.visible = this.style.showGroundShadow;
    this.rootGroup.add(this.groundShadow);

    this.applyProfileFraming();
  }

  public setContextLost(lost: boolean): void {
    this.contextLost = lost;
  }

  public setProfile(enemyNameOrProfile: string | Enemy3DProfile): void {
    this.profile =
      typeof enemyNameOrProfile === 'string'
        ? getEnemy3DProfile(enemyNameOrProfile)
        : enemyNameOrProfile;
    this.applyProfileFraming();
  }

  public getProfile(): Enemy3DProfile {
    return this.profile;
  }

  public getActiveClip(): Enemy3DClipId {
    return this.activeClip;
  }

  private applyProfileFraming(): void {
    const hoverScale = this.profile.hover ? 0.72 : 1.0;
    const baseScale = this.profile.shadowScale ?? (this.profile.isBoss ? 1.24 : 1.0);
    const s = baseScale * hoverScale;
    this.groundShadow.scale.set(s, 1, s);
    this.groundShadowMat.uniforms.uOpacity.value = this.profile.hover ? 0.11 : 0.18;

    const targetY = this.profile.cameraTargetY ?? (this.profile.isBoss ? 0.80 : 0.74);
    const scaleZoom = this.profile.zoomScale ?? (this.profile.isBoss ? 0.86 : 1.0);
    const effectiveZoom = Math.max(0.42, Math.min(2.4, this.zoom * scaleZoom));
    this.camera.position.set(0, targetY + 0.02, 6.74 / effectiveZoom);
    this.camera.lookAt(0, targetY, 0);
    this.syncOrthoCamera();
  }

  private ensurePaperCutoutResources(): void {
    if (this.paperFbo) return;
    this.paperFbo = new THREE.WebGLRenderTarget(ENEMY_PAPER_FBO_SIZE, ENEMY_PAPER_FBO_SIZE, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 45);
    this.syncOrthoCamera();

    this.paperPostScene = new THREE.Scene();
    this.paperPostCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.paperPostQuadGeo = new THREE.PlaneGeometry(2, 2);
    this.paperPostMat = new THREE.ShaderMaterial({
      vertexShader: ENEMY_PAPER_CUTOUT_VERT,
      fragmentShader: ENEMY_PAPER_CUTOUT_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uSceneTex: { value: this.paperFbo.texture },
        uOutlineRadius: { value: 0.022 },
        uAspect: { value: Math.max(0.25, this.camera.aspect || 1) },
        uPaperColor: { value: new THREE.Color('#FBF8F1') },
        uRimEdgeColor: { value: new THREE.Color('#DFD3BE') },
        uShadowColor: { value: new THREE.Color('#2C1E12') },
        uShadowAlpha: { value: 0.24 },
        uShadowOffset: { value: new THREE.Vector2(-0.009, 0.017) },
        uBgColor: { value: new THREE.Color('#F4ECDA') },
        uHasOpaqueBg: { value: 0.0 },
        uGrainStrength: { value: 0.035 },
      },
    });
    this.paperPostMesh = new THREE.Mesh(this.paperPostQuadGeo, this.paperPostMat);
    this.paperPostMesh.frustumCulled = false;
    this.paperPostScene.add(this.paperPostMesh);
  }

  private syncOrthoCamera(): void {
    if (!this.orthoCamera) return;
    const aspect = Math.max(0.25, this.camera.aspect || 1);
    const targetY = this.profile.cameraTargetY ?? (this.profile.isBoss ? 0.80 : 0.74);
    const scaleZoom = this.profile.zoomScale ?? (this.profile.isBoss ? 0.86 : 1.0);
    const effectiveZoom = Math.max(0.42, Math.min(2.4, this.zoom * scaleZoom));
    const d = 6.74 / effectiveZoom;
    const halfH = d * Math.tan(THREE.MathUtils.degToRad(9)) * 1.07;
    this.orthoCamera.left = -halfH * aspect;
    this.orthoCamera.right = halfH * aspect;
    this.orthoCamera.top = halfH;
    this.orthoCamera.bottom = -halfH;
    this.orthoCamera.position.set(0, targetY + 0.02, 6.74);
    this.orthoCamera.lookAt(0, targetY, 0);
    this.orthoCamera.updateProjectionMatrix();
  }

  private disposePaperCutoutResources(): void {
    if (this.paperFbo) {
      this.paperFbo.dispose();
      this.paperFbo = null;
    }
    if (this.paperPostQuadGeo) {
      this.paperPostQuadGeo.dispose();
      this.paperPostQuadGeo = null;
    }
    if (this.paperPostMat) {
      this.paperPostMat.dispose();
      this.paperPostMat = null;
    }
    this.paperPostMesh = null;
    this.paperPostScene = null;
    this.paperPostCamera = null;
    this.orthoCamera = null;
  }

  private disposeMaterialWithUnusedMaps(
    mat: THREE.Material,
    keptTextures: ReadonlySet<THREE.Texture>
  ): void {
    const std = mat as THREE.MeshStandardMaterial;
    const maps = [
      std.map,
      std.normalMap,
      std.roughnessMap,
      std.metalnessMap,
      std.emissiveMap,
      std.aoMap,
      std.alphaMap,
    ];
    for (const tex of maps) {
      if (tex && tex !== this.fallbackWhiteTexture && !keptTextures.has(tex)) {
        tex.dispose();
      }
    }
    mat.dispose();
  }

  private clearActiveModel(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer = null;
    }
    this.actions.clear();
    if (this.activeModel) {
      this.rootGroup.remove(this.activeModel);
      const disposedSkeletons = new Set<THREE.Skeleton>();
      this.activeModel.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const sm = node as THREE.SkinnedMesh;
        if (sm.isSkinnedMesh && sm.skeleton && !disposedSkeletons.has(sm.skeleton)) {
          disposedSkeletons.add(sm.skeleton);
          sm.skeleton.dispose();
        }
      });
      this.activeModel = null;
    }
    const disposedMaps = new Set<THREE.Texture>();
    for (const m of this.celMaterials) {
      const mapTex = m.uniforms.uMap?.value as THREE.Texture | null | undefined;
      if (mapTex && mapTex !== this.fallbackWhiteTexture && !disposedMaps.has(mapTex)) {
        disposedMaps.add(mapTex);
        mapTex.dispose();
      }
      m.dispose();
    }
    for (const m of this.outlineMaterials) {
      m.dispose();
    }
    this.celMaterials = [];
    this.outlineMaterials = [];
    this.outlineMeshes = [];
  }

  public resize(
    width: number,
    height: number,
    dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1
  ): void {
    if (this.disposed) return;
    if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) return;
    const safeDpr = Number.isFinite(dpr) && dpr > 0 ? Math.min(dpr, 2) : 1;
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.renderer.setPixelRatio(safeDpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.syncOrthoCamera();

    const resVec = new THREE.Vector2(w * safeDpr, h * safeDpr);
    for (const om of this.outlineMaterials) {
      om.uniforms.uResolution.value.copy(resVec);
    }
  }

  private buildCelMaterialForGltfMat(
    origMat: THREE.Material | undefined,
    keptTextures: Set<THREE.Texture>
  ): { mat: THREE.ShaderMaterial; role: string; allowOutline: boolean; renderOrder: number } {
    const std = origMat as THREE.MeshStandardMaterial | undefined;
    const role = normalizeRoleName(std?.name);
    const overrideHex = this.profile.paletteOverrides?.[role as EnemyMaterialRole];

    let baseColor: THREE.Color;
    if (overrideHex) {
      baseColor = new THREE.Color(overrideHex);
    } else if (std?.color) {
      baseColor = std.color.clone();
    } else {
      baseColor = new THREE.Color('#D6B483');
    }

    const unlit = isUnlitRole(role);
    const shadowColor = unlit ? baseColor.clone() : computeCelShadowColor(baseColor);
    const diffuseMap = !overrideHex && std?.map ? std.map : null;
    if (diffuseMap) {
      keptTextures.add(diffuseMap);
      diffuseMap.colorSpace = THREE.SRGBColorSpace;
      diffuseMap.anisotropy = this.maxAnisotropy;
    }

    const alpha =
      std && typeof std.opacity === 'number' && std.transparent
        ? Math.max(0.05, Math.min(1.0, std.opacity))
        : 1.0;
    const isTransparent = alpha < 0.99;
    const layer = resolveRoleLayering(role);

    const celMat = new THREE.ShaderMaterial({
      vertexShader: ENEMY_TOON_VERT,
      fragmentShader: ENEMY_TOON_FRAG,
      transparent: isTransparent,
      depthWrite: !isTransparent,
      wireframe: this.style.wireframe,
      polygonOffset: layer.polygonOffset,
      polygonOffsetFactor: layer.polygonOffsetFactor,
      polygonOffsetUnits: layer.polygonOffsetFactor,
      uniforms: {
        uBaseColor: { value: baseColor },
        uShadowColor: { value: shadowColor },
        uLightDir: { value: LIGHT_DIR.clone() },
        uShadowThreshold: { value: -0.22 },
        uUnlit: { value: unlit ? 1.0 : 0.0 },
        uUseMap: { value: diffuseMap ? 1.0 : 0.0 },
        uAlpha: { value: alpha },
        uMap: { value: diffuseMap ?? this.fallbackWhiteTexture },
      },
    });

    const allowOutline = !ALWAYS_NO_OUTLINE_ROLES.has(role) && !isTransparent;
    return { mat: celMat, role, allowOutline, renderOrder: layer.renderOrder };
  }

  public async loadGlb(
    urlOrBuffer: string | ArrayBuffer,
    enemyNameOrProfile?: string | Enemy3DProfile
  ): Promise<Enemy3DTelemetry> {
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
      const emptyKept = new Set<THREE.Texture>();
      const disposedSkeletons = new Set<THREE.Skeleton>();
      const disposedMats = new Set<THREE.Material>();
      gltf.scene.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const sm = node as THREE.SkinnedMesh;
        if (sm.isSkinnedMesh && sm.skeleton && !disposedSkeletons.has(sm.skeleton)) {
          disposedSkeletons.add(sm.skeleton);
          sm.skeleton.dispose();
        }
        const mats = Array.isArray(mesh.material)
          ? mesh.material
          : mesh.material
            ? [mesh.material]
            : [];
        for (const mat of mats) {
          if (!disposedMats.has(mat)) {
            disposedMats.add(mat);
            this.disposeMaterialWithUnusedMaps(mat, emptyKept);
          }
        }
      });
      return this.telemetry;
    }

    if (enemyNameOrProfile !== undefined) {
      this.setProfile(enemyNameOrProfile);
    }
    this.clearActiveModel();

    const model = gltf.scene;
    const drawSize = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(drawSize);
    if (drawSize.x < 1 || drawSize.y < 1) drawSize.set(512, 512);

    let totalTris = 0;
    let totalVerts = 0;
    let boneCount = 0;
    const meshesToProcess: THREE.Mesh[] = [];

    model.traverse((node) => {
      if ((node as THREE.Bone).isBone) {
        boneCount++;
      }
      if ((node as THREE.Mesh).isMesh) {
        meshesToProcess.push(node as THREE.Mesh);
      }
    });

    const replacedGltfMaterials = new Set<THREE.Material>();
    const keptGltfTextures = new Set<THREE.Texture>();
    const collectReplaced = (mat: THREE.Material | THREE.Material[] | undefined) => {
      if (!mat) return;
      if (Array.isArray(mat)) {
        for (const m of mat) replacedGltfMaterials.add(m);
      } else {
        replacedGltfMaterials.add(mat);
      }
    };

    const inkHex = this.profile.outlineHex ?? MOCHI_INK;
    const outlineScale = this.profile.outlineScale ?? 1.0;

    for (const mesh of meshesToProcess) {
      const geo = mesh.geometry;
      totalVerts += geo.attributes.position.count;
      totalTris += geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
      mesh.frustumCulled = false;

      const maxWeight = attachEnemySmoothNormal(geo);
      ensureGeometryHasUv(geo);
      collectReplaced(mesh.material);

      let allowOutline = false;
      let maxRenderOrder = 2;

      if (Array.isArray(mesh.material)) {
        const nextMats: THREE.ShaderMaterial[] = [];
        for (const rawMat of mesh.material) {
          const built = this.buildCelMaterialForGltfMat(rawMat, keptGltfTextures);
          nextMats.push(built.mat);
          this.celMaterials.push(built.mat);
          if (built.allowOutline) allowOutline = true;
          if (built.renderOrder > maxRenderOrder) maxRenderOrder = built.renderOrder;
        }
        mesh.material = nextMats;
      } else {
        const built = this.buildCelMaterialForGltfMat(mesh.material, keptGltfTextures);
        mesh.material = built.mat;
        this.celMaterials.push(built.mat);
        allowOutline = built.allowOutline;
        maxRenderOrder = built.renderOrder;
      }

      mesh.renderOrder = maxRenderOrder;

      if (!allowOutline || maxWeight < 0.05) {
        continue;
      }

      const outlineMat = new THREE.ShaderMaterial({
        vertexShader: ENEMY_OUTLINE_VERT,
        fragmentShader: ENEMY_OUTLINE_FRAG,
        side: THREE.BackSide,
        depthWrite: true,
        uniforms: {
          uOutlineColor: { value: new THREE.Color(inkHex) },
          uOutlineWidth: { value: this.style.outlinePx },
          uScaleBias: { value: outlineScale },
          uDepthBias: { value: 0.00045 },
          uResolution: { value: drawSize.clone() },
        },
      });

      let outlineMesh: THREE.Mesh;
      const sm = mesh as THREE.SkinnedMesh;
      if (sm.isSkinnedMesh && sm.skeleton) {
        const skOutline = new THREE.SkinnedMesh(geo, outlineMat);
        skOutline.bind(sm.skeleton, sm.bindMatrix);
        skOutline.morphTargetDictionary = sm.morphTargetDictionary;
        skOutline.morphTargetInfluences = sm.morphTargetInfluences;
        outlineMesh = skOutline;
        sm.parent?.add(outlineMesh);
      } else {
        outlineMesh = new THREE.Mesh(geo, outlineMat);
        mesh.add(outlineMesh);
      }

      outlineMesh.name = `${mesh.name}_Outline`;
      outlineMesh.visible = this.style.showOutlines;
      outlineMesh.frustumCulled = false;
      outlineMesh.renderOrder = Math.max(1, maxRenderOrder - 1);

      this.outlineMeshes.push(outlineMesh);
      this.outlineMaterials.push(outlineMat);
    }

    for (const origMat of replacedGltfMaterials) {
      this.disposeMaterialWithUnusedMaps(origMat, keptGltfTextures);
    }

    this.activeModel = model;
    this.rootGroup.add(model);

    this.mixer = new THREE.AnimationMixer(model);
    this.actions.clear();
    const clipNames: string[] = [];
    for (const clip of gltf.animations) {
      clipNames.push(clip.name);
      const act = this.mixer.clipAction(clip);
      act.setLoop(THREE.LoopRepeat, Infinity);
      this.actions.set(clip.name, act);
    }

    this.applyProfileFraming();
    this.playClip('neutral', 0);
    if (this.mixer) this.mixer.update(0);
    this.renderOnce();

    this.telemetry = {
      triangles: Math.round(totalTris),
      vertices: totalVerts,
      bones: boneCount,
      clips: clipNames,
      drawCalls: this.renderer.info.render.calls,
    };
    return this.telemetry;
  }

  public setOrbit(yawDeg: number, pitchDeg = 0, zoom = 1.0): void {
    const safeYaw = Number.isFinite(yawDeg) ? yawDeg : THREE.MathUtils.radToDeg(this.yawRad);
    const safePitch = Number.isFinite(pitchDeg) ? pitchDeg : THREE.MathUtils.radToDeg(this.pitchRad);
    const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1.0;

    this.yawRad = THREE.MathUtils.degToRad(safeYaw);
    this.pitchRad = THREE.MathUtils.degToRad(safePitch);
    this.zoom = Math.max(0.45, Math.min(2.4, safeZoom));
    this.rootGroup.rotation.set(this.pitchRad, this.yawRad, 0);
    this.applyProfileFraming();
  }

  private applyBackground(): void {
    if (this.style.backgroundHex === 'transparent') {
      if (this.hasAlpha) {
        this.scene.background = null;
        this.renderer.setClearColor(0x000000, 0);
      } else {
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

  public setStyle(patch: Partial<EnemyToonStyleConfig>): void {
    const prevPaper = Boolean(this.style.paperCutout);
    this.style = { ...this.style, ...patch };
    const nextPaper = Boolean(this.style.paperCutout);
    if (nextPaper !== prevPaper) {
      this.mixerAccumSec = 0;
      this.mixerNeedsImmediateStep = true;
    }
    this.applyBackground();
    this.groundShadow.visible = this.style.showGroundShadow;
    for (const om of this.outlineMeshes) om.visible = this.style.showOutlines;
    for (const omat of this.outlineMaterials) {
      omat.uniforms.uOutlineWidth.value = this.style.outlinePx;
    }
    for (const cmat of this.celMaterials) {
      cmat.wireframe = this.style.wireframe;
    }
  }

  public playClip(clipId: Enemy3DClipId, fadeSec = 0.14): void {
    const resolved: Enemy3DClipId = this.actions.has(clipId)
      ? clipId
      : this.actions.has('idle')
        ? 'idle'
        : 'neutral';
    const next = this.actions.get(resolved);
    if (!next) return;

    const prev = this.actions.get(this.activeClip);
    this.activeClip = resolved;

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
    this.mixerAccumSec = 0;
    this.mixerNeedsImmediateStep = true;
  }

  public seekClipNormalized(clipId: Enemy3DClipId, normT: number): void {
    if (!this.mixer) return;
    const resolved: Enemy3DClipId = this.actions.has(clipId)
      ? clipId
      : this.actions.has('neutral')
        ? 'neutral'
        : ((this.actions.keys().next().value as Enemy3DClipId | undefined) ?? 'neutral');

    for (const [id, act] of this.actions.entries()) {
      if (id === resolved) {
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
    this.activeClip = resolved;
    this.mixer.update(1e-6);
  }

  public getNormalizedTime(): number {
    const act = this.actions.get(this.activeClip);
    if (!act) return 0;
    const dur = Math.max(0.001, act.getClip().duration);
    return (((act.time % dur) + dur) % dur) / dur;
  }

  public update(deltaSec: number): void {
    if (this.disposed || this.contextLost) return;
    const safeDt = Number.isFinite(deltaSec) && deltaSec >= 0 ? deltaSec : 0;
    if (this.mixer) {
      if (this.style?.paperCutout) {
        this.mixerAccumSec = (this.mixerAccumSec ?? 0) + safeDt;
        const immediate = this.mixerNeedsImmediateStep === true;
        if (immediate || this.mixerAccumSec >= ENEMY_PAPER_ANIM_STEP_SEC) {
          const stepDt = immediate
            ? Math.max(0, this.mixerAccumSec)
            : Math.floor(this.mixerAccumSec / ENEMY_PAPER_ANIM_STEP_SEC) * ENEMY_PAPER_ANIM_STEP_SEC;
          this.mixerAccumSec = immediate ? 0 : this.mixerAccumSec - stepDt;
          this.mixerNeedsImmediateStep = false;
          this.mixer.update(stepDt);
        }
      } else {
        this.mixer.update(safeDt);
      }
    }
    this.renderOnce();
  }

  public renderOnce(): void {
    if (this.disposed || this.contextLost) return;
    if (this.style?.paperCutout && typeof this.renderer.setRenderTarget === 'function') {
      this.ensurePaperCutoutResources();
      if (
        this.paperFbo &&
        this.orthoCamera &&
        this.paperPostScene &&
        this.paperPostCamera &&
        this.paperPostMat
      ) {
        this.syncOrthoCamera();
        const prevBg = this.scene.background;
        const prevShadowVis = this.groundShadow.visible;
        const prevClearAlpha = this.renderer.getClearAlpha();
        this.renderer.getClearColor(this.tmpClearColor);

        const aspect = Math.max(0.25, this.camera.aspect || 1);
        this.tmpFboRes.set(ENEMY_PAPER_FBO_SIZE * aspect, ENEMY_PAPER_FBO_SIZE);
        this.renderer.getDrawingBufferSize(this.tmpScreenRes);
        if (this.tmpScreenRes.x < 1 || this.tmpScreenRes.y < 1) {
          this.tmpScreenRes.set(ENEMY_PAPER_FBO_SIZE, ENEMY_PAPER_FBO_SIZE);
        }
        for (const om of this.outlineMaterials) {
          om.uniforms.uResolution.value.copy(this.tmpFboRes);
        }

        this.scene.background = null;
        this.groundShadow.visible = false;
        this.renderer.setRenderTarget(this.paperFbo);
        this.renderer.setClearColor(0x000000, 0);
        this.renderer.clear(true, true, true);
        this.renderer.render(this.scene, this.orthoCamera);
        const pass1Calls = this.renderer.info.render.calls;

        this.scene.background = prevBg;
        this.groundShadow.visible = prevShadowVis;
        for (const om of this.outlineMaterials) {
          om.uniforms.uResolution.value.copy(this.tmpScreenRes);
        }

        const isTransparentCanvas = this.style.backgroundHex === 'transparent' && this.hasAlpha;
        this.paperPostMat.uniforms.uSceneTex.value = this.paperFbo.texture;
        this.paperPostMat.uniforms.uAspect.value = aspect;
        this.paperPostMat.uniforms.uHasOpaqueBg.value = isTransparentCanvas ? 0.0 : 1.0;
        this.paperPostMat.uniforms.uShadowAlpha.value = this.style.showGroundShadow ? 0.24 : 0.16;
        if (!isTransparentCanvas) {
          const bgHex =
            this.style.backgroundHex === 'transparent' ? '#F5EEE0' : this.style.backgroundHex;
          (this.paperPostMat.uniforms.uBgColor.value as THREE.Color).set(bgHex);
        }

        this.renderer.setRenderTarget(null);
        if (isTransparentCanvas) {
          this.renderer.setClearColor(0x000000, 0);
        } else {
          this.renderer.setClearColor(this.tmpClearColor, 1);
        }
        this.renderer.clear(true, true, true);
        this.renderer.render(this.paperPostScene, this.paperPostCamera);
        this.telemetry.drawCalls = pass1Calls + this.renderer.info.render.calls;
        this.renderer.setClearColor(this.tmpClearColor, prevClearAlpha);
        return;
      }
    }
    this.renderer.render(this.scene, this.camera);
    this.telemetry.drawCalls = this.renderer.info.render.calls;
  }

  public dispose(): void {
    this.disposed = true;
    this.clearActiveModel();
    this.disposePaperCutoutResources();
    this.fallbackWhiteTexture.dispose();
    this.groundShadow.geometry.dispose();
    this.groundShadowMat.dispose();
    this.renderer.dispose();
  }
}
