/**
 * 3D Cosmetic Manager for NShapes Track A (Blender 5.3 + Three.js 2D-Cel Shader).
 *
 * - Lazily fetches & caches each of the 6 slot-pack GLBs (`cosmetics-{hats,eyewear,neck,outfits,capes,props}.glb`)
 *   ONLY when the player equips an item in that slot (0 KB network overhead until used, instant swapping once cached).
 * - Applies the EXACT Mashimaro 2D-cel shader + crack-free inverted-hull ink outlines so every hat, eyewear,
 *   neckwear, outfit, cape, and handheld prop blends seamlessly with all 14 3D fighters.
 * - Supports live Style Store colorway swatches (`primary`, `secondary`, `accent`, `stroke`),
 *   per-species anti-clipping bone fits (`CHARACTER_3D_COSMETIC_FITS`), animated sub-parts
 *   (`Spin_*` propeller blades, `Float_*` halo), dynamic arm sleeves (`ArmMountL/R`),
 *   and front cape clasps (`FrontMount`).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { COSMETICS_BY_ID } from '@/rig/cosmetics';
import type {
  CosmeticColorSet,
  CosmeticItemDef,
  CosmeticSlot,
  RigCharacterId,
} from '@/rig/types';
import { fetchGlbArrayBuffer, resolveCosmetic3DPackUrl } from '@/three/character3DAssets';
import { getCharacter3DCosmeticFit, type Slot3DFit } from '@/three/character3DProfiles';
import {
  createCosmeticStudioMaterial,
  type Character3DRenderMode,
} from '@/three/studioPbrLighting';
import { getProceduralCosmetic3DTemplate } from '@/three/proceduralCosmetics3D';

export type Cosmetic3DLoadout = Partial<
  Record<CosmeticSlot, CosmeticItemDef | string | null | undefined>
>;
export type Cosmetic3DColorOverrides = Partial<
  Record<CosmeticSlot, CosmeticColorSet | undefined>
>;

function extractItemId(val: CosmeticItemDef | string | null | undefined): string | null {
  if (!val) return null;
  return typeof val === 'string' ? val : val.id;
}

const COSMETIC_SLOTS_ORDER: readonly CosmeticSlot[] = [
  'outfit',
  'cape',
  'neck',
  'hat',
  'eyewear',
  'prop',
];

const FIXED_ROLE_HEX: Record<string, string> = {
  Mat_Highlight: '#FFFBF2',
  Mat_Gold: '#E9C358',
  Mat_Brown: '#6E4629',
  Mat_Blush: '#E68F88',
  Mat_Sky: '#93C2DC',
  Mat_Orange: '#E28644',
  Mat_Indigo: '#757FA6',
  Mat_DarkRed: '#6D231D',
  Mat_Steel: '#565D66',
};

const LIGHT_DIR = new THREE.Vector3(-0.30, 0.78, 0.55).normalize();

// Rigid-mesh (non-skinned) 2-band Mashimaro storybook cel shader
const COSMETIC_TOON_VERT = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vViewNormal;

  vec3 safeNormalize(vec3 v) {
    float l = length(v);
    return l > 0.0001 ? v / l : vec3(0.0, 1.0, 0.0);
  }

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewNormal = safeNormalize(normalMatrix * normal);
    vWorldNormal = safeNormalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const COSMETIC_TOON_FRAG = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uShadowColor;
  uniform vec3 uLitColor;
  uniform vec3 uLightDir;
  uniform float uAlpha;

  varying vec3 vWorldNormal;
  varying vec3 vViewNormal;

  vec3 safeNormalize(vec3 v) {
    float l = length(v);
    return l > 0.0001 ? v / l : vec3(0.0, 1.0, 0.0);
  }

  void main() {
    vec3 n = safeNormalize(vWorldNormal);
    float ndl = dot(n, safeNormalize(uLightDir));

    // Crisp 2-band storybook cel shadow with warm sunlit upper-left lift
    float litMask = smoothstep(-0.22 - 0.014, -0.22 + 0.014, ndl);
    vec3 col = mix(uShadowColor, uBaseColor, litMask);

    float hlMask = smoothstep(0.66, 0.80, ndl);
    col = mix(col, uLitColor, hlMask * 0.34);

    // Subtle crisp glass specular diagonal for translucent lenses
    if (uAlpha < 0.95) {
      vec3 vn = safeNormalize(vViewNormal);
      float glassSheen = smoothstep(0.76, 0.92, dot(vn, normalize(vec3(-0.35, 0.45, 0.82))));
      col = mix(col, vec3(1.0, 0.985, 0.95), glassSheen * 0.45);
    }

    gl_FragColor = vec4(col, uAlpha);
    #include <colorspace_fragment>
  }
`;

// Rigid-mesh inverted-hull outline using baked SmoothNormal vertex color
const COSMETIC_OUTLINE_VERT = /* glsl */ `
  attribute vec3 aSmoothNormal;
  attribute float aOutlineWeight;

  uniform float uOutlineWidth;
  uniform vec2 uResolution;
  uniform float uDepthBias;

  vec3 safeNormalize(vec3 v) {
    float l = length(v);
    return l > 0.0001 ? v / l : vec3(0.0, 1.0, 0.0);
  }

  void main() {
    vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vec3 viewN = safeNormalize(normalMatrix * aSmoothNormal);
    vec4 clipNorm = projectionMatrix * vec4(viewN, 0.0);
    vec2 screenDir = clipNorm.xy;
    float len = length(screenDir);
    if (len > 0.0001) {
      screenDir /= len;
    } else {
      screenDir = vec2(0.0, 1.0);
    }
    vec2 ndcOffset = screenDir * (uOutlineWidth * aOutlineWeight * 2.0) / max(uResolution, vec2(1.0));
    clipPos.xy += ndcOffset * clipPos.w;
    clipPos.z += uDepthBias * clipPos.w;
    gl_Position = clipPos;
  }
`;

const COSMETIC_OUTLINE_FRAG = /* glsl */ `
  uniform vec3 uOutlineColor;
  void main() {
    gl_FragColor = vec4(uOutlineColor, 1.0);
    #include <colorspace_fragment>
  }
`;

function mixHexColor(hex: string, targetHex: string, ratio: number): THREE.Color {
  return new THREE.Color(hex).lerp(new THREE.Color(targetHex), ratio);
}

function makeCelTones(baseHex: string, lift = 0.22, shade = 0.24): {
  base: THREE.Color;
  lit: THREE.Color;
  shadow: THREE.Color;
} {
  return {
    base: new THREE.Color(baseHex),
    lit: mixHexColor(baseHex, '#FFFBF2', lift),
    shadow: mixHexColor(baseHex, '#2C1C18', shade),
  };
}

function attachCosmeticSmoothNormal(geometry: THREE.BufferGeometry): number {
  const posAttr = geometry.attributes.position;
  const colorAttr = geometry.attributes.color;
  const normAttr = geometry.attributes.normal;
  const count = posAttr.count;
  const smoothArr = new Float32Array(count * 3);
  const weightArr = new Float32Array(count);
  let maxWeight = 0;

  if (colorAttr) {
    const hasAlpha = colorAttr.itemSize >= 4;
    for (let i = 0; i < count; i++) {
      const nx = colorAttr.getX(i) * 2.0 - 1.0;
      const ny = colorAttr.getY(i) * 2.0 - 1.0;
      const nz = colorAttr.getZ(i) * 2.0 - 1.0;
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-4) {
        smoothArr[i * 3] = nx / len;
        smoothArr[i * 3 + 1] = ny / len;
        smoothArr[i * 3 + 2] = nz / len;
      } else if (normAttr) {
        const rx = normAttr.getX(i);
        const ry = normAttr.getY(i);
        const rz = normAttr.getZ(i);
        const rLen = Math.hypot(rx, ry, rz);
        smoothArr[i * 3] = rLen > 1e-4 ? rx / rLen : 0;
        smoothArr[i * 3 + 1] = rLen > 1e-4 ? ry / rLen : 1;
        smoothArr[i * 3 + 2] = rLen > 1e-4 ? rz / rLen : 0;
      } else {
        smoothArr[i * 3] = 0;
        smoothArr[i * 3 + 1] = 1;
        smoothArr[i * 3 + 2] = 0;
      }
      const w = hasAlpha ? colorAttr.getW(i) : 1.0;
      weightArr[i] = w;
      if (w > maxWeight) maxWeight = w;
    }
  } else if (normAttr) {
    for (let i = 0; i < count; i++) {
      const rx = normAttr.getX(i);
      const ry = normAttr.getY(i);
      const rz = normAttr.getZ(i);
      const rLen = Math.hypot(rx, ry, rz);
      smoothArr[i * 3] = rLen > 1e-4 ? rx / rLen : 0;
      smoothArr[i * 3 + 1] = rLen > 1e-4 ? ry / rLen : 1;
      smoothArr[i * 3 + 2] = rLen > 1e-4 ? rz / rLen : 0;
      weightArr[i] = 1.0;
      maxWeight = 1.0;
    }
  } else {
    for (let i = 0; i < count; i++) {
      smoothArr[i * 3] = 0;
      smoothArr[i * 3 + 1] = 1;
      smoothArr[i * 3 + 2] = 0;
      weightArr[i] = 1.0;
    }
    maxWeight = 1.0;
  }

  geometry.setAttribute('aSmoothNormal', new THREE.BufferAttribute(smoothArr, 3));
  geometry.setAttribute('aOutlineWeight', new THREE.BufferAttribute(weightArr, 1));
  return maxWeight;
}

// Module-level parsed GLTF pack cache (shared across character swaps -> 0ms re-equip!)
const PACK_PROMISE_CACHE = new Map<CosmeticSlot, Promise<THREE.Group>>();
let customPackUrlResolver: ((slot: CosmeticSlot) => Promise<string>) | null = null;

/** Allows headless verification scripts to inject local HTTP pack URLs cleanly. */
export function setCosmeticPackUrlResolver(fn: ((slot: CosmeticSlot) => Promise<string>) | null): void {
  customPackUrlResolver = fn;
  PACK_PROMISE_CACHE.clear();
}

function loadCosmeticPackTemplate(slot: CosmeticSlot): Promise<THREE.Group> {
  const existing = PACK_PROMISE_CACHE.get(slot);
  if (existing) return existing;

  const promise = (async () => {
    const url = customPackUrlResolver
      ? await customPackUrlResolver(slot)
      : await resolveCosmetic3DPackUrl(slot);
    const loader = new GLTFLoader();
    const gltf = await new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>(
      (resolve, reject) => {
        if (typeof fetch === 'function') {
          fetchGlbArrayBuffer(url)
            .then((buf) => loader.parse(buf, '', resolve, reject))
            .catch(reject);
        } else {
          loader.load(url, resolve, undefined, reject);
        }
      }
    );
    // Pre-attach smooth normal attributes once on template geometries so clones share geometry buffers!
    gltf.scene.traverse((node) => {
      const m = node as THREE.Mesh;
      if (m.isMesh && m.geometry) {
        attachCosmeticSmoothNormal(m.geometry);
      }
    });
    return gltf.scene;
  })();

  PACK_PROMISE_CACHE.set(slot, promise);
  promise.catch(() => {
    PACK_PROMISE_CACHE.delete(slot);
  });
  return promise;
}

function resolveRoleColorAndAlpha(
  roleName: string,
  itemId: string,
  palette: CosmeticColorSet
): { hex: string; alpha: number; skipOutline: boolean } {
  if (roleName === 'Mat_Primary') {
    return { hex: palette.primary, alpha: 1.0, skipOutline: false };
  }
  if (roleName === 'Mat_PrimaryDark') {
    const dark = mixHexColor(palette.primary, '#231814', 0.26);
    return { hex: `#${dark.getHexString()}`, alpha: 1.0, skipOutline: false };
  }
  if (roleName === 'Mat_Secondary') {
    return { hex: palette.secondary, alpha: 1.0, skipOutline: false };
  }
  if (roleName === 'Mat_Accent') {
    return { hex: palette.accent, alpha: 1.0, skipOutline: false };
  }
  if (roleName === 'Mat_Ink') {
    return { hex: palette.stroke ?? '#361E1D', alpha: 1.0, skipOutline: true };
  }
  if (roleName === 'Mat_Glass') {
    if (itemId === 'cyber_visor') {
      return { hex: palette.primary, alpha: 0.72, skipOutline: false };
    }
    return { hex: palette.secondary, alpha: 0.44, skipOutline: true };
  }
  const fixed = FIXED_ROLE_HEX[roleName];
  if (fixed) {
    return { hex: fixed, alpha: 1.0, skipOutline: false };
  }
  return { hex: palette.primary, alpha: 1.0, skipOutline: false };
}

interface PropTrackState {
  anchor: THREE.Group;
  pawMarker: THREE.Object3D;
  restArmWorldQuatInv: THREE.Quaternion;
  restLocalGrip: THREE.Vector3;
}

interface MountedSlotHandle {
  nodes: THREE.Object3D[];
  celMaterials: THREE.Material[];
  outlineMaterials: THREE.ShaderMaterial[];
  outlineMeshes: THREE.Mesh[];
  spinNodes: THREE.Object3D[];
  floatNodes: { node: THREE.Object3D; baseY: number }[];
  propTrack?: PropTrackState;
}

export interface CosmeticRigContext {
  characterId: RigCharacterId;
  bonesByName: ReadonlyMap<string, THREE.Bone>;
  rootGroup: THREE.Group;
  drawSize: THREE.Vector2;
  outlinePx: number;
  showOutlines: boolean;
  wireframe: boolean;
  renderMode?: Character3DRenderMode;
}

export class Cosmetic3DManager {
  private equipped: Partial<Record<CosmeticSlot, string>> = {};
  private colorOverrides: Cosmetic3DColorOverrides = {};
  private mounted = new Map<CosmeticSlot, MountedSlotHandle>();
  private rigCtx: CosmeticRigContext | null = null;
  private equipSeq = 0;
  private elapsedSec = 0;
  private disposed = false;

  // Cached neutral-pose Arm_L world matrix inverse & world quat for upright handheld prop mounting
  private restArmLInvMatrix = new THREE.Matrix4();
  private restArmLInvQuat = new THREE.Quaternion();
  private hasRestArmL = false;

  public bindRig(ctx: CosmeticRigContext): void {
    this.clearAllMounted();
    this.rigCtx = ctx;
    this.captureRestArmL(ctx);
    void this.syncAll().catch(() => {});
  }

  public unbindRig(): void {
    this.equipSeq++;
    this.clearAllMounted();
    this.rigCtx = null;
    this.hasRestArmL = false;
  }

  private captureRestArmL(ctx: CosmeticRigContext): void {
    const armL = ctx.bonesByName.get('Arm_L');
    if (!armL) {
      this.hasRestArmL = false;
      return;
    }
    ctx.rootGroup.updateMatrixWorld(true);
    const invRoot = ctx.rootGroup.matrixWorld.clone().invert();
    const armModelMat = invRoot.multiply(armL.matrixWorld.clone());
    this.restArmLInvMatrix.copy(armModelMat).invert();

    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    armModelMat.decompose(pos, quat, scale);
    this.restArmLInvQuat.copy(quat).invert();
    this.hasRestArmL = true;
  }

  public hasEquippedEyewear(): boolean {
    return this.mounted.has('eyewear');
  }

  public isSlotMounted(slot: CosmeticSlot): boolean {
    return this.mounted.has(slot);
  }

  public setLoadout(
    equipped?: Cosmetic3DLoadout | null,
    colorOverrides?: Cosmetic3DColorOverrides | null,
    onApplied?: () => void
  ): void {
    const nextEq: Partial<Record<CosmeticSlot, string>> = {};
    if (equipped) {
      for (const slot of COSMETIC_SLOTS_ORDER) {
        const id = extractItemId(equipped[slot]);
        if (id) nextEq[slot] = id;
      }
    }
    const nextCol: Cosmetic3DColorOverrides = colorOverrides ? { ...colorOverrides } : {};
    this.equipped = nextEq;
    this.colorOverrides = nextCol;
    void this.syncAll()
      .catch(() => {})
      .finally(() => {
        if (!this.disposed) onApplied?.();
      });
  }

  public setStyle(showOutlines: boolean, outlinePx: number, wireframe: boolean, drawSize: THREE.Vector2): void {
    if (this.rigCtx) {
      this.rigCtx.showOutlines = showOutlines;
      this.rigCtx.outlinePx = outlinePx;
      this.rigCtx.wireframe = wireframe;
      this.rigCtx.drawSize.copy(drawSize);
    }
    for (const h of this.mounted.values()) {
      for (const om of h.outlineMeshes) om.visible = showOutlines;
      for (const omat of h.outlineMaterials) {
        omat.uniforms.uOutlineWidth.value = outlinePx * 0.86;
        omat.uniforms.uResolution.value.copy(drawSize);
      }
      for (const cmat of h.celMaterials) {
        if ('wireframe' in cmat) {
          (cmat as THREE.MeshPhysicalMaterial | THREE.ShaderMaterial).wireframe = wireframe;
        }
      }
    }
  }

  public resize(drawSize: THREE.Vector2): void {
    if (this.rigCtx) this.rigCtx.drawSize.copy(drawSize);
    for (const h of this.mounted.values()) {
      for (const omat of h.outlineMaterials) {
        omat.uniforms.uResolution.value.copy(drawSize);
      }
    }
  }

  // Reusable scratch math objects for zero-GC per-frame wrist-stabilized prop tracking
  private readonly tmpInvRoot = new THREE.Matrix4();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpDeltaQuat = new THREE.Quaternion();
  private readonly identityQuat = new THREE.Quaternion();

  public update(dt: number): void {
    this.elapsedSec += dt;
    for (const h of this.mounted.values()) {
      for (const sp of h.spinNodes) {
        sp.rotation.y += dt * 11.0;
      }
      for (const fl of h.floatNodes) {
        fl.node.position.y = fl.baseY + Math.sin(this.elapsedSec * 3.2) * 0.024;
      }
    }
    this.syncDynamicAttachments();
  }

  /**
   * Keeps handheld props locked to Arm_L's live paw tip in model space while stabilizing
   * wrist orientation (28% slerp toward arm delta) so Cheer/Attack/Boogie hold props UP
   * and clearly visible instead of flipping backward behind the character's head!
   */
  public syncDynamicAttachments(): void {
    const ctx = this.rigCtx;
    if (!ctx) return;
    const propHandle = this.mounted.get('prop');
    const track = propHandle?.propTrack;
    if (!track) return;
    const armLBone = ctx.bonesByName.get('Arm_L');
    if (!armLBone) return;

    ctx.rootGroup.updateMatrixWorld(true);
    this.tmpInvRoot.copy(ctx.rootGroup.matrixWorld).invert();

    // Live paw-tip position in rootGroup (model-local) space
    this.tmpMat.copy(this.tmpInvRoot).multiply(track.pawMarker.matrixWorld);
    this.tmpPos.setFromMatrixPosition(this.tmpMat);
    // Gentle outward + forward cushion when paw raises high overhead (e.g. Cheer!) so props clear ears/gills
    const liftFactor = Math.max(0, Math.min(1, (this.tmpPos.y - 0.52) / 0.35));
    this.tmpPos.x += liftFactor * 0.14;
    this.tmpPos.z += liftFactor * 0.12;
    track.anchor.position.copy(this.tmpPos);

    // Subtle expressive wrist follow (28% of arm delta rotation) keeping prop upright & readable!
    this.tmpMat.copy(this.tmpInvRoot).multiply(armLBone.matrixWorld);
    this.tmpMat.decompose(this.tmpScale, this.tmpQuat, this.tmpScale);
    this.tmpDeltaQuat.copy(this.tmpQuat).multiply(track.restArmWorldQuatInv);
    track.anchor.quaternion.copy(this.identityQuat).slerp(this.tmpDeltaQuat, 0.24);
  }

  private clearSlot(slot: CosmeticSlot): void {
    const h = this.mounted.get(slot);
    if (!h) return;
    for (const n of h.nodes) {
      n.parent?.remove(n);
    }
    h.celMaterials.forEach((m) => m.dispose());
    h.outlineMaterials.forEach((m) => m.dispose());
    this.mounted.delete(slot);
  }

  private clearAllMounted(): void {
    for (const slot of Array.from(this.mounted.keys())) {
      this.clearSlot(slot);
    }
  }

  private async syncAll(): Promise<void> {
    const ctx = this.rigCtx;
    if (!ctx || this.disposed) return;
    const seq = ++this.equipSeq;

    // Determine which slot packs are needed right now
    const neededSlots: CosmeticSlot[] = [];
    for (const slot of COSMETIC_SLOTS_ORDER) {
      const id = this.equipped[slot];
      if (id && COSMETICS_BY_ID[id]) {
        neededSlots.push(slot);
      } else {
        this.clearSlot(slot);
      }
    }

    if (neededSlots.length === 0) return;

    const settledSlots = await Promise.allSettled(
      neededSlots.map(async (slot) => {
        try {
          const pack = await loadCosmeticPackTemplate(slot);
          return { slot, pack };
        } catch {
          return { slot, pack: null as THREE.Group | null };
        }
      })
    );

    if (this.disposed || seq !== this.equipSeq || this.rigCtx !== ctx) return;

    this.clearAllMounted();
    const fitAll = getCharacter3DCosmeticFit(ctx.characterId);

    for (const settled of settledSlots) {
      if (settled.status !== 'fulfilled') continue;
      const { slot, pack } = settled.value;
      const itemId = this.equipped[slot];
      if (!itemId) continue;
      const itemDef = COSMETICS_BY_ID[itemId];
      if (!itemDef) continue;

      const templateRoot =
        pack?.getObjectByName(`Item_${itemId}`) ?? getProceduralCosmetic3DTemplate(itemId);
      if (!templateRoot) continue;

      const palette: CosmeticColorSet = {
        ...itemDef.defaultColors,
        ...(this.colorOverrides[slot] ?? {}),
      };

      const handle = this.mountItem(ctx, slot, itemId, templateRoot, palette, fitAll[slot]);
      if (handle) {
        this.mounted.set(slot, handle);
      }
    }
  }

  private mountItem(
    ctx: CosmeticRigContext,
    slot: CosmeticSlot,
    itemId: string,
    templateRoot: THREE.Object3D,
    palette: CosmeticColorSet,
    fit?: Slot3DFit
  ): MountedSlotHandle | null {
    const clone = templateRoot.clone(true);
    const celMaterials: THREE.Material[] = [];
    const outlineMaterials: THREE.ShaderMaterial[] = [];
    const outlineMeshes: THREE.Mesh[] = [];
    const spinNodes: THREE.Object3D[] = [];
    const floatNodes: { node: THREE.Object3D; baseY: number }[] = [];
    const mountedRoots: THREE.Object3D[] = [];
    const isStudio = (ctx.renderMode ?? 'studio') === 'studio';

    const inkHex = palette.stroke ?? '#361E1D';
    const hideBandanaStar =
      itemId === 'star_bandana' &&
      palette.accent.toLowerCase() === palette.primary.toLowerCase();

    // Collect detached special sub-mounts BEFORE traversing meshes
    let armMountL: THREE.Object3D | null = null;
    let armMountR: THREE.Object3D | null = null;
    let frontMount: THREE.Object3D | null = null;

    const meshesToStyle: THREE.Mesh[] = [];
    clone.traverse((node) => {
      if (node.name === 'ArmMountL') armMountL = node;
      else if (node.name === 'ArmMountR') armMountR = node;
      else if (node.name === 'FrontMount') frontMount = node;
      if (node.name.startsWith('Spin_')) spinNodes.push(node);
      if (node.name.startsWith('Float_')) floatNodes.push({ node, baseY: node.position.y });
      if ((node as THREE.Mesh).isMesh) {
        meshesToStyle.push(node as THREE.Mesh);
      }
    });

    // Apply 2D-cel shader + crack-free inverted-hull outlines to every sub-mesh
    const renderOrderBase =
      slot === 'eyewear' ? 15 : slot === 'hat' ? 14 : slot === 'prop' ? 13 : slot === 'neck' ? 13 : 12;

    for (const mesh of meshesToStyle) {
      if (hideBandanaStar && mesh.name === 'SB_Star') {
        mesh.visible = false;
        continue;
      }

      const rawMat = mesh.material as THREE.Material | undefined;
      const roleName = (rawMat?.name || 'Mat_Primary').replace(/\.\d+$/, '');
      const { hex, alpha, skipOutline } = resolveRoleColorAndAlpha(roleName, itemId, palette);
      const isTransparent = alpha < 0.99;

      if (isStudio) {
        const pbrMat = createCosmeticStudioMaterial({
          roleName,
          itemId,
          hex,
          alpha,
          palette,
          wireframe: ctx.wireframe,
        });
        mesh.material = pbrMat;
        mesh.castShadow = !isTransparent;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.renderOrder = isTransparent ? renderOrderBase + 2 : renderOrderBase;
        celMaterials.push(pbrMat);
      } else {
        const tones = makeCelTones(hex);
        const celMat = new THREE.ShaderMaterial({
          vertexShader: COSMETIC_TOON_VERT,
          fragmentShader: COSMETIC_TOON_FRAG,
          transparent: isTransparent,
          depthWrite: !isTransparent,
          wireframe: ctx.wireframe,
          uniforms: {
            uBaseColor: { value: tones.base },
            uShadowColor: { value: tones.shadow },
            uLitColor: { value: tones.lit },
            uLightDir: { value: LIGHT_DIR.clone() },
            uAlpha: { value: alpha },
          },
        });
        mesh.material = celMat;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.frustumCulled = false;
        mesh.renderOrder = isTransparent ? renderOrderBase + 2 : renderOrderBase;
        celMaterials.push(celMat);

        // Skip outline for tiny detail dots (outline_weight == 0 baked in alpha) or dark ink/lens fill
        const weightAttr = mesh.geometry.attributes.aOutlineWeight;
        let hasOutlineWeight = true;
        if (weightAttr && weightAttr.count > 0 && weightAttr.getX(0) < 0.05) {
          hasOutlineWeight = false;
        }
        if (!skipOutline && hasOutlineWeight) {
          const outlineMat = new THREE.ShaderMaterial({
            vertexShader: COSMETIC_OUTLINE_VERT,
            fragmentShader: COSMETIC_OUTLINE_FRAG,
            side: THREE.BackSide,
            uniforms: {
              uOutlineColor: { value: new THREE.Color(inkHex) },
              uOutlineWidth: { value: ctx.outlinePx * 0.86 },
              uResolution: { value: ctx.drawSize.clone() },
              uDepthBias: { value: 0.00055 },
            },
          });
          const outlineMesh = new THREE.Mesh(mesh.geometry, outlineMat);
          outlineMesh.name = `${mesh.name}_Outline`;
          outlineMesh.visible = ctx.showOutlines;
          outlineMesh.frustumCulled = false;
          outlineMesh.renderOrder = renderOrderBase - 1;
          mesh.add(outlineMesh);
          outlineMaterials.push(outlineMat);
          outlineMeshes.push(outlineMesh);
        }
      }
    }

    // Reparent special sub-mounts (outfit arm sleeves + cape front clasps!)
    const headBone = ctx.bonesByName.get('Head') ?? ctx.rootGroup;
    const spineBone = ctx.bonesByName.get('Spine') ?? ctx.rootGroup;
    const armLBone = ctx.bonesByName.get('Arm_L');
    const armRBone = ctx.bonesByName.get('Arm_R');

    if (armMountL) {
      const mL = armMountL as THREE.Object3D;
      mL.parent?.remove(mL);
      if (!fit?.hideSleeves && armLBone) {
        const wrapL = new THREE.Group();
        wrapL.name = `Cosmetic_${slot}_ArmL`;
        wrapL.position.set(0, 0.02, 0);
        wrapL.add(mL);
        armLBone.add(wrapL);
        mountedRoots.push(wrapL);
      }
    }
    if (armMountR) {
      const mR = armMountR as THREE.Object3D;
      mR.parent?.remove(mR);
      if (!fit?.hideSleeves && armRBone) {
        const wrapR = new THREE.Group();
        wrapR.name = `Cosmetic_${slot}_ArmR`;
        wrapR.position.set(0, 0.02, 0);
        wrapR.add(mR);
        armRBone.add(wrapR);
        mountedRoots.push(wrapR);
      }
    }
    if (frontMount) {
      const mF = frontMount as THREE.Object3D;
      mF.parent?.remove(mF);
      const frontWrap = new THREE.Group();
      frontWrap.name = `Cosmetic_${slot}_Front`;
      frontWrap.position.set(0, 0.265, 0.020);
      const neckFit = getCharacter3DCosmeticFit(ctx.characterId).neck;
      if (neckFit?.scale) {
        frontWrap.scale.set(neckFit.scale[0], neckFit.scale[1], neckFit.scale[2]);
      }
      frontWrap.add(mF);
      spineBone.add(frontWrap);
      mountedRoots.push(frontWrap);
    }

    // Mount main item onto its bone socket with canonical offset + species anti-clipping fit!
    const anchor = new THREE.Group();
    anchor.name = `Cosmetic_${slot}_${itemId}`;
    anchor.add(clone);

    const ox = fit?.offset?.[0] ?? 0;
    const oy = fit?.offset?.[1] ?? 0;
    const oz = fit?.offset?.[2] ?? 0;
    const sx = fit?.scale?.[0] ?? 1;
    const sy = fit?.scale?.[1] ?? 1;
    const sz = fit?.scale?.[2] ?? 1;

    if (slot === 'hat') {
      anchor.position.set(0 + ox, 0.762 + oy, 0.038 + oz);
      anchor.scale.set(sx, sy, sz);
      if (fit?.rot) anchor.rotation.set(fit.rot[0], fit.rot[1], fit.rot[2]);
      headBone.add(anchor);
    } else if (slot === 'eyewear') {
      anchor.position.set(0 + ox, 0.435 + oy, 0.470 + oz);
      anchor.scale.set(sx, sy, sz);
      if (fit?.rot) anchor.rotation.set(fit.rot[0], fit.rot[1], fit.rot[2]);
      headBone.add(anchor);
    } else if (slot === 'neck') {
      anchor.position.set(0 + ox, 0.265 + oy, 0.020 + oz);
      anchor.scale.set(sx, sy, sz);
      if (fit?.rot) anchor.rotation.set(fit.rot[0], fit.rot[1], fit.rot[2]);
      spineBone.add(anchor);
    } else if (slot === 'outfit') {
      anchor.position.set(0 + ox, 0 + oy, 0 + oz);
      anchor.scale.set(sx, sy, sz);
      if (fit?.rot) anchor.rotation.set(fit.rot[0], fit.rot[1], fit.rot[2]);
      spineBone.add(anchor);
    } else if (slot === 'cape') {
      anchor.position.set(0 + ox, 0.195 + oy, -0.340 + oz);
      anchor.scale.set(sx, sy, sz);
      if (fit?.rot) anchor.rotation.set(fit.rot[0], fit.rot[1], fit.rot[2]);
      spineBone.add(anchor);
    } else if (slot === 'prop') {
      if (armLBone && this.hasRestArmL) {
        const wg = fit?.worldGrip ?? [0.365, 0.435, 0.415];
        const localGrip = new THREE.Vector3(wg[0] + ox, wg[1] + oy, wg[2] + oz).applyMatrix4(
          this.restArmLInvMatrix
        );
        const pawMarker = new THREE.Object3D();
        pawMarker.name = `Cosmetic_PropMarker_${itemId}`;
        pawMarker.position.copy(localGrip);
        armLBone.add(pawMarker);
        mountedRoots.push(pawMarker);

        anchor.position.set(wg[0] + ox, wg[1] + oy, wg[2] + oz);
        anchor.scale.set(sx, sy, sz);
        ctx.rootGroup.add(anchor);
        mountedRoots.push(anchor);

        const handle: MountedSlotHandle = {
          nodes: mountedRoots,
          celMaterials,
          outlineMaterials,
          outlineMeshes,
          spinNodes,
          floatNodes,
          propTrack: {
            anchor,
            pawMarker,
            restArmWorldQuatInv: this.restArmLInvQuat.clone(),
            restLocalGrip: localGrip,
          },
        };
        this.mounted.set(slot, handle);
        this.syncDynamicAttachments();
        return handle;
      } else {
        anchor.position.set(0.365 + ox, -0.015 + oy, 0.415 + oz);
        anchor.scale.set(sx, sy, sz);
        spineBone.add(anchor);
      }
    }

    mountedRoots.push(anchor);
    return {
      nodes: mountedRoots,
      celMaterials,
      outlineMaterials,
      outlineMeshes,
      spinNodes,
      floatNodes,
    };
  }

  public dispose(): void {
    this.disposed = true;
    this.unbindRig();
  }
}
