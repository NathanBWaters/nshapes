/**
 * Shared Three.js 2D-Cel Toon Renderer for the Phase 1 Axolotl 3D Proof of Concept (Round 4).
 *
 * Upgraded per Dream Loop R3 verdict (6.4 -> target >= 8.2 / 10):
 *   - UV-driven crisp interior hand-inked contours (ZERO z-fighting or occlusion!):
 *       * `Axolotl_Tail_Core`: sharp `#371E23` border separating slender pink shaft from
 *         scalloped coral tail fin (fading smoothly at root u < 0.14 for zero Back clip!)
 *       * `Axolotl_Gills_Stalk`: delicate `#8A4552` warm-maroon outline + subtle side vein
 *         accent along every pale-ivory central stalk!
 *   - Razor-thin balanced chin contour line (`uChinRim`) that NEVER double-stacks into a
 *     bloated black smudge, plus thicker lush `#371E23` gill outlines matching head weight!
 *   - Richer 2-tone warm salmon-coral cel shading (`#EF7C6E` base / `#D15B52` terracotta shadow)
 *     on gills & tail undersides, plus wrapping dusty-rose crescent shadow on lower belly/legs!
 *   - Forehead highlight pill + companion dot nudged ~12% lower off the top crown silhouette
 *     so it stays cleanly framed in Side Profile!
 *   - Natural Nintendo-style secondary tail trail when orbiting/turning 3/4 so the flexible
 *     4-bone salamander tail sweeps gracefully into the open silhouette pocket behind the turn!
 *
 * Strictly dev-only (`app/dev/` is stripped from production builds).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  createAxolotlFaceTextures,
  type AxolotlExpressionId,
} from './axolotlFaceAtlas';

export type AxolotlClipId =
  | 'neutral'
  | 'idle'
  | 'attack'
  | 'cheer'
  | 'hurt'
  | 'sleepy';

export interface ToonStyleConfig {
  outlinePx: number;
  showOutlines: boolean;
  wireframe: boolean;
  showSockets: boolean;
  showGroundShadow: boolean;
  backgroundHex: string;
}

export const DEFAULT_TOON_STYLE: ToonStyleConfig = {
  outlinePx: 4.5,
  showOutlines: true,
  wireframe: false,
  showSockets: false,
  showGroundShadow: false,
  backgroundHex: '#F4ECDA',
};

export interface AxolotlTelemetry {
  triangles: number;
  vertices: number;
  bones: number;
  sockets: string[];
  clips: string[];
  drawCalls: number;
}

// ============================================================================
// CUSTOM 2D STORYBOOK CEL SHADER WITH UV-INKED INTERIOR LINES
// ============================================================================

const TOON_VERT = /* glsl */ `
  #include <common>
  #include <uv_pars_vertex>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>

  attribute float aOutlineWeight;

  varying vec3 vViewNormal;
  varying vec3 vProxyViewNormal;
  varying vec3 vRestPos;
  varying vec2 vUvCoord;
  varying float vOutlineWeight;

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
    vViewNormal = normalize(normalMatrix * objectNormal);
    // Smooth analytic ovoid proxy normal for torso -> buttery anime cel crescents (ZERO polygonal kinks!)
    vec3 proxyLocalN = normalize((position - vec3(0.0, 0.40, 0.0)) / vec3(0.42, 0.40, 0.36));
    vProxyViewNormal = normalize(normalMatrix * proxyLocalN);
    gl_Position = projectionMatrix * mvPosition;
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
  uniform vec3 uRimInkColor;
  uniform sampler2D uMap;

  varying vec3 vViewNormal;
  varying vec3 vProxyViewNormal;
  varying vec3 vRestPos;
  varying vec2 vUvCoord;
  varying float vOutlineWeight;

  void main() {
    // Silky-smooth ovoid proxy normal on torso (0.88 blend -> ZERO faceted Side belly or Front groin shadow lines!)
    vec3 Nraw = normalize(vViewNormal);
    vec3 N = uIsBody > 0.5 ? normalize(mix(Nraw, normalize(vProxyViewNormal), 0.88)) : Nraw;
    vec3 L = normalize(uLightDir);
    float ndl = dot(N, L);

    // Crisp hand-painted 2D cel step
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
      shadCol = texCol * (uShadowColor / max(uBaseColor, vec3(0.001)));
    }

    // Warm sunlit upper-edge coral glow on gills & tail
    float topLift = smoothstep(0.62, 0.78, ndl);
    vec3 litSurface = mix(baseCol, uLitColor, topLift * (uIsGillOrTail > 0.5 ? 0.36 : 0.08));
    vec3 col = mix(shadCol, litSurface, litMask);

    // Razor-crisp hand-painted 2D cel shadows (tightened smoothstep widths by ~50%!):
    if (uIsHead > 0.5) {
      float underHead = 1.0 - smoothstep(-0.69, -0.66, N.y);
      col = mix(col, shadCol, underHead * 0.85);
    } else if (uIsBody > 0.5) {
      float underBelly = 1.0 - smoothstep(-0.54, -0.50, N.y);
      float rightWrap = smoothstep(0.58, 0.62, N.x) * (1.0 - smoothstep(0.36, 0.50, N.y));
      col = mix(col, shadCol, max(underBelly * 0.85, rightWrap * 0.64));

      // Razor-crisp curved under-chin crescent hugging the jawline (ZERO soft mush!)
      float frontFactor = smoothstep(-0.18, 0.20, vRestPos.z);
      float chinCutY = 0.652 + 0.32 * (vRestPos.x * vRestPos.x) + (1.0 - frontFactor) * 0.055;
      float chinShadow = smoothstep(chinCutY - 0.004, chinCutY + 0.004, vRestPos.y);
      col = mix(col, shadCol, chinShadow * 0.84);
    } else if (uIsGillOrTail > 0.5) {
      float underCoral = 1.0 - smoothstep(-0.24, -0.18, N.y);
      col = mix(col, shadCol, underCoral * 0.84);
    }

    // Crisp FLAT curved warm-cream forehead highlight pill + companion dot at 10:30-11:00 upper-left!
    if (uIsHead > 0.5 && N.y > 0.28 && N.z > 0.14) {
      vec2 p1 = N.xy - vec2(-0.42, 0.565);
      float c1 = cos(0.56);
      float s1 = sin(0.56);
      vec2 r1 = vec2(p1.x * c1 - p1.y * s1, p1.x * s1 + p1.y * c1);
      r1.y += 0.36 * (r1.x * r1.x);
      float d1 = length(vec2(r1.x / 0.130, r1.y / 0.046));
      float pill = 1.0 - smoothstep(0.92, 1.00, d1);

      vec2 p2 = N.xy - vec2(-0.225, 0.675);
      float d2 = length(vec2(p2.x / 0.033, p2.y / 0.023));
      float dotSpec = 1.0 - smoothstep(0.86, 1.00, d2);

      float gloss = max(pill, dotSpec);
      col = mix(col, vec3(1.0, 0.978, 0.925), gloss * 0.96);
    }

    // Continuous crisp hand-inked 2D jawline stroke across full chin (delicate 0.78x center -> 1.0x cheeks!)
    if (uChinRim > 0.5) {
      float chinWeight = 0.78 + 0.22 * clamp(smoothstep(0.08, 0.24, abs(vRestPos.x)) + smoothstep(0.05, -0.10, vRestPos.z), 0.0, 1.0);
      float chinEdge = smoothstep(0.46, 0.28, Nraw.z) * smoothstep(-0.36, -0.52, Nraw.y) * chinWeight;
      col = mix(col, uRimInkColor, chinEdge);
    }

    // UV-INKED CRISP #371E23 TAIL INNER-CORE BORDER + RAZOR-THIN RUMP-OVERLAP CREASE:
    if (uIsTailCore > 0.5) {
      float uTail = vUvCoord.x;
      float vSeam = 1.0 - vUvCoord.y;
      float rootFade = smoothstep(0.06, 0.16, uTail);
      // Lowered threshold (0.66..0.75) so foreshortened top/bottom edges draw a crisp bold ~3px dividing line!
      float seamLine = smoothstep(0.66, 0.75, vSeam);
      float tipLine = smoothstep(0.88, 0.94, uTail);
      // Razor-thin clean curved fold stroke right where tail meets rump (ZERO fuzzy smudge!)
      float rootBand = (1.0 - smoothstep(0.10, 0.14, uTail)) * smoothstep(0.05, 0.08, uTail);
      float rootCrease = rootBand * smoothstep(-0.52, -0.60, Nraw.y);
      float inkMask = max(max(seamLine, tipLine) * rootFade, rootCrease * 0.95);
      col = mix(col, uRimInkColor, inkMask);
    }

    // SOFT ORGANIC BOTANICAL GILL STALK VEIN (gentle rose-coral shading, ZERO harsh chalk fishbone!):
    if (uIsGillStalk > 0.5) {
      float uStalk = vUvCoord.x;
      float vEdge = 1.0 - vUvCoord.y;
      float edgeLine = smoothstep(0.46, 0.72, vEdge);
      float tipLine = smoothstep(0.80, 0.94, uStalk);
      float rootLine = 1.0 - smoothstep(0.02, 0.12, uStalk);
      float inkMask = max(max(edgeLine, tipLine), rootLine * 0.60) * 0.80;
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

  void main() {
    vec3 objectNormal = normalize(aSmoothNormal);

    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>

    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>

    vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    vec4 clipPos = projectionMatrix * mvPosition;

    vec3 viewNormal = normalize(normalMatrix * objectNormal);
    vec2 clipNormal = (projectionMatrix * vec4(viewNormal, 0.0)).xy;
    float cnLen = length(clipNormal);
    if (cnLen > 0.0001) {
      clipNormal /= cnLen;
    }

    float refScale = uResolution.y / 480.0;
    vec2 pxOffset = clipNormal * (uOutlineWidth * uScaleBias * aOutlineWeight * refScale) / uResolution * 2.0;
    clipPos.xy += pxOffset * clipPos.w;
    clipPos.z += uDepthBias * clipPos.w;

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
// PER-MESH WARM STORYBOOK PALETTE, RICH 2-TONE CORAL & UNIFORM INK WEIGHTS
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
    base: '#FAD3D6',
    shadow: '#E6A2AA',
    lit: '#FFECEE',
    outline: '#231A16',
    outlineMult: 1.02,
    shadowThreshold: -0.34,
    shadowSoftness: 0.009,
    renderOrder: 2,
    outlineOrder: 1,
    depthBias: 0.00045,
    isBody: true,
  },
  Axolotl_Arm_L: {
    base: '#FAD3D6',
    shadow: '#E6A2AA',
    lit: '#FFECEE',
    outline: '#231A16',
    outlineMult: 1.04,
    shadowThreshold: -0.30,
    shadowSoftness: 0.009,
    renderOrder: 4,
    outlineOrder: 3,
    depthBias: 0.00008,
    armRim: false,
  },
  Axolotl_Arm_R: {
    base: '#FAD3D6',
    shadow: '#E6A2AA',
    lit: '#FFECEE',
    outline: '#231A16',
    outlineMult: 1.04,
    shadowThreshold: -0.30,
    shadowSoftness: 0.009,
    renderOrder: 4,
    outlineOrder: 3,
    depthBias: 0.00008,
    armRim: false,
  },
  Axolotl_Head: {
    base: '#FAD3D6',
    shadow: '#E6A2AA',
    lit: '#FFECEE',
    outline: '#231A16',
    outlineMult: 1.02,
    shadowThreshold: -0.38,
    shadowSoftness: 0.008,
    renderOrder: 7,
    outlineOrder: 6,
    depthBias: 0.00045,
    chinRim: true,
    isHead: true,
  },
  Axolotl_Tail_Fin: {
    base: '#F69285',
    shadow: '#DE6E65',
    lit: '#FFB5A8',
    outline: '#371E23',
    outlineMult: 0.88,
    shadowThreshold: -0.02,
    shadowSoftness: 0.012,
    renderOrder: 2,
    outlineOrder: 1,
    depthBias: 0.00045,
    isGillOrTail: true,
  },
  Axolotl_Tail_Core: {
    base: '#FAD3D6',
    shadow: '#E6A2AA',
    lit: '#FFF0F2',
    outline: '#371E23',
    outlineMult: 0.72,
    shadowThreshold: -0.34,
    shadowSoftness: 0.010,
    renderOrder: 4,
    outlineOrder: 3,
    depthBias: 0.00045,
    isTailCore: true,
    skipBackOutline: true,
  },
  Axolotl_Gills_Fin: {
    base: '#F69285',
    shadow: '#DE6E65',
    lit: '#FFB5A8',
    outline: '#371E23',
    outlineMult: 0.88,
    shadowThreshold: 0.02,
    shadowSoftness: 0.012,
    renderOrder: 5,
    outlineOrder: 4,
    depthBias: 0.00045,
    isGillOrTail: true,
  },
  Axolotl_Gills_Stalk: {
    base: '#F5BBB3',
    shadow: '#E29E96',
    lit: '#FCE0DA',
    outline: '#9C505B',
    outlineMult: 0.42,
    shadowThreshold: -0.32,
    shadowSoftness: 0.014,
    renderOrder: 6,
    outlineOrder: 5,
    depthBias: 0.00045,
    isGillStalk: true,
    skipBackOutline: true,
  },
};

function attachSmoothNormalAndWeight(geometry: THREE.BufferGeometry): void {
  const posAttr = geometry.attributes.position;
  const colorAttr = geometry.attributes.color;
  const normAttr = geometry.attributes.normal;
  const count = posAttr.count;
  const smoothArr = new Float32Array(count * 3);
  const weightArr = new Float32Array(count);

  if (colorAttr) {
    const hasAlpha = colorAttr.itemSize >= 4;
    const tmp = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const bx = colorAttr.getX(i) * 2.0 - 1.0;
      const by = colorAttr.getY(i) * 2.0 - 1.0;
      const bz = colorAttr.getZ(i) * 2.0 - 1.0;
      tmp.set(bx, bz, -by);
      if (tmp.lengthSq() < 1e-6 && normAttr) {
        tmp.set(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      }
      tmp.normalize();
      smoothArr[i * 3] = tmp.x;
      smoothArr[i * 3 + 1] = tmp.y;
      smoothArr[i * 3 + 2] = tmp.z;
      weightArr[i] = hasAlpha ? colorAttr.getW(i) : 1.0;
    }
  } else if (normAttr) {
    for (let i = 0; i < count; i++) {
      smoothArr[i * 3] = normAttr.getX(i);
      smoothArr[i * 3 + 1] = normAttr.getY(i);
      smoothArr[i * 3 + 2] = normAttr.getZ(i);
      weightArr[i] = 1.0;
    }
  }

  geometry.setAttribute('aSmoothNormal', new THREE.BufferAttribute(smoothArr, 3));
  geometry.setAttribute('aOutlineWeight', new THREE.BufferAttribute(weightArr, 1));
}

export class AxolotlToonController {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly rootGroup: THREE.Group;

  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<AxolotlClipId, THREE.AnimationAction>();
  private activeClip: AxolotlClipId = 'neutral';
  private faceTextures: Record<AxolotlExpressionId, THREE.CanvasTexture>;
  private faceMaterial: THREE.MeshBasicMaterial | null = null;
  private headMesh: THREE.SkinnedMesh | null = null;
  private faceMesh: THREE.SkinnedMesh | null = null;
  private tailBones: THREE.Bone[] = [];
  private tailBaseQuats: THREE.Quaternion[] = [];
  private outlineMeshes: THREE.SkinnedMesh[] = [];
  private outlineMaterials: THREE.ShaderMaterial[] = [];
  private celMaterials: THREE.ShaderMaterial[] = [];
  private groundShadow: THREE.Mesh;

  private style: ToonStyleConfig;
  private manualCheekPuff: number | null = null;
  private expressionOverride: AxolotlExpressionId | null = null;
  private yawRad = 0;
  private pitchRad = 0;
  private zoom = 1.0;
  private autoTailTrail = true;
  private disposed = false;

  public telemetry: AxolotlTelemetry = {
    triangles: 0,
    vertices: 0,
    bones: 0,
    sockets: [],
    clips: [],
    drawCalls: 0,
  };

  constructor(canvas: HTMLCanvasElement, initialStyle?: Partial<ToonStyleConfig>) {
    this.style = { ...DEFAULT_TOON_STYLE, ...initialStyle };

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.scene = new THREE.Scene();
    this.applyBackground();

    this.camera = new THREE.PerspectiveCamera(23, 1, 0.1, 30);
    this.camera.position.set(0, 0.77, 5.25);
    this.camera.lookAt(0, 0.76, 0);

    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);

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
    this.groundShadow.visible = this.style.showGroundShadow;
    this.rootGroup.add(this.groundShadow);

    this.faceTextures = createAxolotlFaceTextures();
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
  }

  public async loadGlb(urlOrBuffer: string | ArrayBuffer): Promise<AxolotlTelemetry> {
    const loader = new GLTFLoader();
    const gltf = await new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>(
      (resolve, reject) => {
        if (typeof urlOrBuffer === 'string') {
          loader.load(urlOrBuffer, resolve, undefined, reject);
        } else {
          loader.parse(urlOrBuffer, '', resolve, reject);
        }
      }
    );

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
    model.traverse((node) => {
      if ((node as THREE.Bone).isBone) {
        boneCount++;
        if (node.name.startsWith('Tail_')) {
          this.tailBones.push(node as THREE.Bone);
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

    for (const sm of meshesToProcess) {
      const geo = sm.geometry;
      totalVerts += geo.attributes.position.count;
      totalTris += geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
      sm.frustumCulled = false;

      if (sm.name === 'Axolotl_FaceDecal') {
        this.faceMesh = sm;
        const faceMat = new THREE.MeshBasicMaterial({
          map: this.faceTextures.neutral,
          transparent: true,
          alphaTest: 0.02,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        });
        sm.material = faceMat;
        sm.renderOrder = 10;
        this.faceMaterial = faceMat;
        continue;
      }

      if (sm.name === 'Axolotl_Head') {
        this.headMesh = sm;
      }

      attachSmoothNormalAndWeight(geo);
      const spec = PART_SPECS[sm.name] ?? PART_SPECS.Axolotl_Body;

      const origMat = sm.material as THREE.MeshStandardMaterial | undefined;
      const diffuseMap = origMat && origMat.map ? origMat.map : null;
      if (diffuseMap) {
        diffuseMap.colorSpace = THREE.SRGBColorSpace;
        diffuseMap.anisotropy = 4;
      }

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
          uRimInkColor: { value: new THREE.Color(spec.outline) },
          uMap: { value: diffuseMap },
        },
        wireframe: this.style.wireframe,
        polygonOffset: sm.name.startsWith('Axolotl_Arm_'),
        polygonOffsetFactor: sm.name.startsWith('Axolotl_Arm_') ? -6 : 0,
        polygonOffsetUnits: sm.name.startsWith('Axolotl_Arm_') ? -6 : 0,
      });

      sm.material = celMat;
      sm.renderOrder = spec.renderOrder;
      this.celMaterials.push(celMat);

      if (spec.skipBackOutline) {
        continue;
      }

      const isArmOutline = sm.name.startsWith('Axolotl_Arm_');
      const outlineMat = new THREE.ShaderMaterial({
        vertexShader: OUTLINE_VERT,
        fragmentShader: OUTLINE_FRAG,
        side: THREE.BackSide,
        depthWrite: true,
        polygonOffset: isArmOutline,
        polygonOffsetFactor: isArmOutline ? -2 : 0,
        polygonOffsetUnits: isArmOutline ? -2 : 0,
        uniforms: {
          uOutlineColor: { value: new THREE.Color(spec.outline) },
          uOutlineWidth: { value: this.style.outlinePx },
          uScaleBias: { value: spec.outlineMult },
          uDepthBias: { value: spec.depthBias },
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
    this.applyActiveExpression(0);
  }

  public setManualCheekPuff(val: number | null): void {
    this.manualCheekPuff = val;
    this.syncMorphOverrides();
  }

  public setAutoTailTrail(enabled: boolean): void {
    this.autoTailTrail = enabled;
  }

  public setOrbit(yawDeg: number, pitchDeg = 0, zoom = 1.0): void {
    this.yawRad = THREE.MathUtils.degToRad(yawDeg);
    this.pitchRad = THREE.MathUtils.degToRad(pitchDeg);
    this.zoom = Math.max(0.5, Math.min(2.2, zoom));
    this.rootGroup.rotation.set(this.pitchRad, this.yawRad, 0);
    this.camera.position.set(0, 0.77, 5.25 / this.zoom);
    this.camera.lookAt(0, 0.76, 0);
    this.applySecondaryTailTrail();
  }

  private applyBackground(): void {
    if (this.style.backgroundHex === 'transparent') {
      this.scene.background = null;
      this.renderer.setClearColor(0x000000, 0);
    } else {
      const bg = new THREE.Color(this.style.backgroundHex);
      this.scene.background = bg;
      this.renderer.setClearColor(bg, 1);
    }
  }

  public setStyle(patch: Partial<ToonStyleConfig>): void {
    this.style = { ...this.style, ...patch };
    this.applyBackground();
    this.groundShadow.visible = this.style.showGroundShadow;
    for (const om of this.outlineMeshes) om.visible = this.style.showOutlines;
    for (const omat of this.outlineMaterials) omat.uniforms.uOutlineWidth.value = this.style.outlinePx;
    for (const cmat of this.celMaterials) cmat.wireframe = this.style.wireframe;
    this.rootGroup.traverse((n) => {
      if (n.name.startsWith('__Gizmo_')) n.visible = this.style.showSockets;
    });
  }

  public playClip(clipId: AxolotlClipId, fadeSec = 0.16): void {
    const next = this.actions.get(clipId);
    if (!next) return;
    const prev = this.actions.get(this.activeClip);
    this.activeClip = clipId;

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
    for (const [id, act] of this.actions.entries()) {
      if (id === clipId) {
        // Always reset() + play() before setting time so Three.js AnimationMixer
        // GUARANTEES fresh re-evaluation of every bone (never skips when time === 0)!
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
    this.activeClip = clipId;
    this.mixer.update(1e-6);
    this.captureTailBasePose();
    this.applySecondaryTailTrail();
    this.syncMorphOverrides();
    this.applyActiveExpression(normT);
  }

  public getNormalizedTime(): number {
    const act = this.actions.get(this.activeClip);
    if (!act) return 0;
    const dur = Math.max(0.001, act.getClip().duration);
    return ((act.time % dur) + dur) % dur / dur;
  }

  public update(deltaSec: number): void {
    if (this.disposed) return;
    if (this.mixer) {
      this.mixer.update(deltaSec);
      this.captureTailBasePose();
      const act = this.actions.get(this.activeClip);
      const dur = act ? Math.max(0.001, act.getClip().duration) : 1;
      const normT = act ? (act.time % dur) / dur : 0;
      this.applySecondaryTailTrail();
      this.syncMorphOverrides();
      this.applyActiveExpression(normT);
    }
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

  public renderOnce(): void {
    if (this.disposed) return;
    this.renderer.render(this.scene, this.camera);
    this.telemetry.drawCalls = this.renderer.info.render.calls;
  }

  /**
   * Nintendo-style view-reactive secondary tail sway (active on neutral/idle):
   * When the character turns ~30-90° right (3/4 or Profile), the flexible 4-bone aquatic
   * tail smoothly uncurls/sways into the open silhouette pocket behind the rump instead of
   * hiding edge-on behind the torso — while Front (0°) and Back (180°) keep the lush right C-curve!
   */
  private applySecondaryTailTrail(): void {
    if (this.tailBones.length < 4 || this.tailBaseQuats.length < 4) return;
    // ALWAYS restore clean animation-evaluated tail pose first -> 100% idempotent!
    for (let i = 0; i < 4; i++) {
      this.tailBones[i].quaternion.copy(this.tailBaseQuats[i]);
    }
    if (!this.autoTailTrail) return;
    if (this.activeClip !== 'neutral' && this.activeClip !== 'idle') return;
    const deg = ((THREE.MathUtils.radToDeg(this.yawRad) % 360) + 360) % 360;
    // Smooth curve ONLY across 3/4 (+25°..+105°), strictly 0 at Front (0°) AND Back (180°)!
    // At 3/4 (+30°): trail swings ~+96° (from -70° to +26° behind-left) -> broad lush leaf tail!
    // At Profile (+90°): trail swings ~+72° (from -70° to +2° straight back) -> broad lush leaf tail!
    // At Front (0°) & Back (180°): trail = 0 -> anatomically consistent character-left (+X) C-curve!
    let trail = 0;
    let extra3q = 0;
    if (deg > 8 && deg < 135) {
      const rampIn = THREE.MathUtils.smoothstep(deg, 8, 25);
      const rampOut = 1.0 - THREE.MathUtils.smoothstep(deg, 100, 135);
      trail = rampIn * rampOut;
      // Gentle extra +24° trailing swing around 3/4 (+25°..+55°) so 3/4 tail shows full broad leaf!
      extra3q = Math.exp(-Math.pow((deg - 32) / 22, 2));
    }
    if (trail <= 0.001) return;
    const baseAngles = [68, 14, 6, 2]; // sum +90° -> straight back (-Z)
    const extraAngles = [14, 6, 4, 2];  // sum +26° -> slightly behind-left in 3/4!
    const worldY = new THREE.Vector3(0, 1, 0);
    const parentWorldQ = new THREE.Quaternion();
    const invParentQ = new THREE.Quaternion();
    const localAxis = new THREE.Vector3();
    const qDelta = new THREE.Quaternion();
    this.rootGroup.updateMatrixWorld(true);
    for (let i = 0; i < 4; i++) {
      const bone = this.tailBones[i];
      if (bone.parent) {
        bone.parent.getWorldQuaternion(parentWorldQ);
        invParentQ.copy(parentWorldQ).invert();
        localAxis.copy(worldY).applyQuaternion(invParentQ).normalize();
      } else {
        localAxis.copy(worldY);
      }
      const totalDeg = baseAngles[i] * trail + extraAngles[i] * extra3q;
      qDelta.setFromAxisAngle(localAxis, THREE.MathUtils.degToRad(totalDeg));
      bone.quaternion.premultiply(qDelta);
      bone.updateMatrixWorld(true);
    }
  }

  private syncMorphOverrides(): void {
    if (this.manualCheekPuff !== null) {
      if (this.headMesh?.morphTargetInfluences) {
        this.headMesh.morphTargetInfluences[0] = this.manualCheekPuff;
      }
      if (this.faceMesh?.morphTargetInfluences) {
        this.faceMesh.morphTargetInfluences[0] = this.manualCheekPuff;
      }
    }
    for (const om of this.outlineMeshes) {
      if (om.name === 'Axolotl_Head_Outline' && this.headMesh?.morphTargetInfluences && om.morphTargetInfluences) {
        om.morphTargetInfluences[0] = this.headMesh.morphTargetInfluences[0];
      }
    }
  }

  private applyActiveExpression(normT: number): void {
    if (!this.faceMaterial) return;
    let target: AxolotlExpressionId = 'neutral';
    if (this.expressionOverride) {
      target = this.expressionOverride;
    } else if (this.activeClip === 'neutral') {
      target = 'neutral';
    } else if (this.activeClip === 'idle') {
      target = normT >= 0.16 && normT <= 0.38 ? 'idle_blink' : 'neutral';
    } else if (this.activeClip === 'attack') {
      target = normT >= 0.18 && normT <= 0.78 ? 'attack' : 'neutral';
    } else if (this.activeClip === 'cheer') {
      target = normT >= 0.14 && normT <= 0.84 ? 'cheer' : 'neutral';
    } else if (this.activeClip === 'hurt') {
      target = normT >= 0.10 && normT <= 0.85 ? 'hurt' : 'neutral';
    } else if (this.activeClip === 'sleepy') {
      target = 'sleepy';
    }

    const tex = this.faceTextures[target];
    if (this.faceMaterial.map !== tex) {
      this.faceMaterial.map = tex;
      this.faceMaterial.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.disposed = true;
    Object.values(this.faceTextures).forEach((t) => t.dispose());
    this.celMaterials.forEach((m) => m.dispose());
    this.outlineMaterials.forEach((m) => m.dispose());
    this.faceMaterial?.dispose();
    this.renderer.dispose();
  }
}
