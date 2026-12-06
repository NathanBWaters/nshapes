import * as THREE from 'three';
import {
  assertValidGlbArrayBuffer,
  buildFallbackUvArray,
  buildSmoothNormalArrays,
  buildWebGL2ContextTiers,
  createResilientWebGLContext,
  drawRoundedRect,
  fetchGlbArrayBuffer,
  type NumericAttributeLike,
} from '@/three/webglResilience';
import { resolveAssetModuleUrl } from '@/three/character3DAssets';
import { Cosmetic3DManager, setCosmeticPackUrlResolver } from '@/three/cosmetic3DManager';
import {
  PROCEDURAL_COSMETIC_3D_IDS,
  getProceduralCosmetic3DTemplate,
} from '@/three/proceduralCosmetics3D';
import { COSMETICS_BY_ID } from '@/rig/cosmetics';
import type { CosmeticSlot } from '@/rig/types';

jest.mock('three', () => {
  class Vector2 {
    x: number;
    y: number;
    constructor(x = 0, y = 0) {
      this.x = x;
      this.y = y;
    }
    copy(v: Vector2) {
      this.x = v.x;
      this.y = v.y;
      return this;
    }
    clone() {
      return new Vector2(this.x, this.y);
    }
  }
  class Vector3 {
    x: number;
    y: number;
    z: number;
    constructor(x = 0, y = 0, z = 0) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
    set(x: number, y: number, z: number) {
      this.x = x;
      this.y = y;
      this.z = z;
      return this;
    }
    copy(v: Vector3) {
      return this.set(v.x, v.y, v.z);
    }
    clone() {
      return new Vector3(this.x, this.y, this.z);
    }
    normalize() {
      const l = Math.hypot(this.x, this.y, this.z) || 1;
      return this.set(this.x / l, this.y / l, this.z / l);
    }
    applyMatrix4() {
      return this;
    }
    setFromMatrixPosition() {
      return this;
    }
  }
  class Quaternion {
    x = 0;
    y = 0;
    z = 0;
    w = 1;
    copy(q: Quaternion) {
      this.x = q.x;
      this.y = q.y;
      this.z = q.z;
      this.w = q.w;
      return this;
    }
    clone() {
      return new Quaternion().copy(this);
    }
    invert() {
      return this;
    }
    multiply() {
      return this;
    }
    slerp() {
      return this;
    }
  }
  class Matrix4 {
    elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    copy() {
      return this;
    }
    clone() {
      return new Matrix4();
    }
    invert() {
      return this;
    }
    multiply() {
      return this;
    }
    decompose() {
      return this;
    }
  }
  class Color {
    r = 1;
    g = 1;
    b = 1;
    constructor(hex?: string | number) {
      if (typeof hex === 'string' && hex.startsWith('#') && hex.length === 7) {
        this.r = parseInt(hex.slice(1, 3), 16) / 255;
        this.g = parseInt(hex.slice(3, 5), 16) / 255;
        this.b = parseInt(hex.slice(5, 7), 16) / 255;
      }
    }
    clone() {
      const c = new Color();
      c.r = this.r;
      c.g = this.g;
      c.b = this.b;
      return c;
    }
    lerp(other: Color, t: number) {
      this.r += (other.r - this.r) * t;
      this.g += (other.g - this.g) * t;
      this.b += (other.b - this.b) * t;
      return this;
    }
    getHSL(target: { h: number; s: number; l: number }) {
      const { r, g, b } = this;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const l = (min + max) / 2;
      let h = 0;
      let s = 0;
      if (min !== max) {
        const d = max - min;
        s = l <= 0.5 ? d / (max + min) : d / (2 - max - min);
        if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h /= 6;
      }
      target.h = h;
      target.s = s;
      target.l = l;
      return target;
    }
    setHSL(h: number, s: number, l: number) {
      if (s === 0) {
        this.r = this.g = this.b = l;
      } else {
        const hue2rgb = (p: number, q: number, t: number) => {
          let tt = t;
          if (tt < 0) tt += 1;
          if (tt > 1) tt -= 1;
          if (tt < 1 / 6) return p + (q - p) * 6 * tt;
          if (tt < 1 / 2) return q;
          if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
          return p;
        };
        const q = l <= 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        this.r = hue2rgb(p, q, h + 1 / 3);
        this.g = hue2rgb(p, q, h);
        this.b = hue2rgb(p, q, h - 1 / 3);
      }
      return this;
    }
    getHexString() {
      const c = (n: number) => Math.max(0, Math.min(255, Math.round(n * 255))).toString(16).padStart(2, '0');
      return `${c(this.r)}${c(this.g)}${c(this.b)}`;
    }
  }
  class BufferAttribute {
    array: Float32Array;
    itemSize: number;
    count: number;
    needsUpdate = false;
    constructor(array: Float32Array | number[], itemSize: number) {
      this.array = array instanceof Float32Array ? array : new Float32Array(array);
      this.itemSize = itemSize;
      this.count = Math.floor(this.array.length / itemSize);
    }
    getX(i: number) {
      return this.array[i * this.itemSize];
    }
    getY(i: number) {
      return this.array[i * this.itemSize + 1];
    }
    getZ(i: number) {
      return this.array[i * this.itemSize + 2];
    }
    getW(i: number) {
      return this.array[i * this.itemSize + 3];
    }
    setZ(i: number, v: number) {
      this.array[i * this.itemSize + 2] = v;
    }
  }
  class Float32BufferAttribute extends BufferAttribute {}
  class BufferGeometry {
    attributes: Record<string, BufferAttribute> = {};
    constructor(verts?: number[]) {
      const arr = Array.isArray(verts) ? verts : [0, 0, 0, 0.1, 0, 0, 0, 0.1, 0];
      this.attributes.position = new Float32BufferAttribute(arr, 3);
      this.attributes.normal = new Float32BufferAttribute(
        new Float32Array(arr.length).map((_, idx) => (idx % 3 === 1 ? 1 : 0)),
        3
      );
    }
    setAttribute(name: string, attr: BufferAttribute) {
      this.attributes[name] = attr;
    }
    computeVertexNormals() {
      const count = this.attributes.position?.count ?? 3;
      const arr = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) arr[i * 3 + 1] = 1;
      this.attributes.normal = new BufferAttribute(arr, 3);
    }
    translate(x: number, y: number, z: number) {
      const p = this.attributes.position;
      if (!p) return this;
      for (let i = 0; i < p.count; i++) {
        p.array[i * 3] += x;
        p.array[i * 3 + 1] += y;
        p.array[i * 3 + 2] += z;
      }
      return this;
    }
    dispose() {}
  }
  class SphereGeometry extends BufferGeometry {}
  class ConeGeometry extends BufferGeometry {}
  class CylinderGeometry extends BufferGeometry {}
  class BoxGeometry extends BufferGeometry {}
  class TorusGeometry extends BufferGeometry {}
  class ExtrudeGeometry extends BufferGeometry {}
  class TubeGeometry extends BufferGeometry {}
  class Shape {
    moveTo() {}
    quadraticCurveTo() {}
  }
  class CatmullRomCurve3 {
    points: Vector3[];
    closed: boolean;
    constructor(points: Vector3[], closed = false) {
      this.points = points;
      this.closed = closed;
    }
  }
  class Material {
    name = '';
    wireframe = false;
    dispose = jest.fn();
  }
  class MeshBasicMaterial extends Material {}
  class MeshStandardMaterial extends Material {
    color: Color;
    roughness = 0.5;
    metalness = 0;
    transparent = false;
    opacity = 1;
    depthWrite = true;
    emissive = new Color('#000000');
    emissiveIntensity = 0;
    envMapIntensity = 1;
    customProgramCacheKey?: () => string;
    onBeforeCompile?: (shader: unknown) => void;
    constructor(params?: Record<string, unknown>) {
      super();
      this.color = (params?.color as Color | undefined) ?? new Color('#ffffff');
      if (params) Object.assign(this, params);
    }
  }
  class MeshPhysicalMaterial extends MeshStandardMaterial {
    clearcoat = 0;
    clearcoatRoughness = 0;
    sheen = 0;
    sheenRoughness = 0;
    sheenColor = new Color('#ffffff');
  }
  class ShaderMaterial extends Material {
    uniforms: Record<string, { value: unknown }>;
    constructor(params?: { uniforms?: Record<string, { value: unknown }> }) {
      super();
      this.uniforms = params?.uniforms ?? {};
    }
  }
  class Object3D {
    name = '';
    parent: Object3D | null = null;
    children: Object3D[] = [];
    position = new Vector3();
    rotation = new Vector3();
    scale = new Vector3(1, 1, 1);
    quaternion = new Quaternion();
    matrixWorld = new Matrix4();
    visible = true;
    frustumCulled = true;
    renderOrder = 0;
    add(child: Object3D) {
      child.parent?.remove(child);
      child.parent = this;
      this.children.push(child);
      return this;
    }
    remove(child: Object3D) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) {
        this.children.splice(idx, 1);
        child.parent = null;
      }
      return this;
    }
    traverse(fn: (node: Object3D) => void) {
      fn(this);
      for (const c of [...this.children]) c.traverse(fn);
    }
    getObjectByName(name: string): Object3D | undefined {
      if (this.name === name) return this;
      for (const c of this.children) {
        const hit = c.getObjectByName(name);
        if (hit) return hit;
      }
      return undefined;
    }
    updateMatrixWorld() {}
    clone(recursive = true): Object3D {
      const Ctor = this.constructor as new () => Object3D;
      const copy = new Ctor();
      copy.name = this.name;
      copy.position.copy(this.position);
      copy.rotation.copy(this.rotation);
      copy.scale.copy(this.scale);
      if (recursive) {
        for (const c of this.children) copy.add(c.clone(true));
      }
      return copy;
    }
  }
  class Group extends Object3D {}
  class Bone extends Object3D {
    isBone = true;
  }
  class Mesh extends Object3D {
    isMesh = true;
    geometry: BufferGeometry;
    material: Material;
    constructor(geometry?: BufferGeometry, material?: Material) {
      super();
      this.geometry = geometry ?? new BufferGeometry();
      this.material = material ?? new MeshBasicMaterial();
    }
    clone(recursive = true): Mesh {
      const copy = new Mesh(this.geometry, this.material);
      copy.name = this.name;
      copy.position.copy(this.position);
      copy.rotation.copy(this.rotation);
      copy.scale.copy(this.scale);
      if (recursive) {
        for (const c of this.children) copy.add(c.clone(true));
      }
      return copy;
    }
  }
  return {
    BackSide: 1,
    Vector2,
    Vector3,
    Quaternion,
    Matrix4,
    Color,
    BufferAttribute,
    Float32BufferAttribute,
    BufferGeometry,
    SphereGeometry,
    ConeGeometry,
    CylinderGeometry,
    BoxGeometry,
    TorusGeometry,
    ExtrudeGeometry,
    TubeGeometry,
    Shape,
    CatmullRomCurve3,
    MeshBasicMaterial,
    MeshStandardMaterial,
    MeshPhysicalMaterial,
    ShaderMaterial,
    Object3D,
    Group,
    Bone,
    Mesh,
  };
});

jest.mock('three/examples/jsm/loaders/GLTFLoader.js', () => {
  const THREE = require('three');
  class GLTFLoader {
    parse(buf: ArrayBuffer, _path: string, onLoad: (gltf: { scene: unknown }) => void, onError?: (err: unknown) => void) {
      try {
        const dv = new DataView(buf);
        const jsonLen = dv.getUint32(12, true);
        const jsonText = new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen));
        const gltf = JSON.parse(jsonText) as { nodes?: { name?: string }[] };
        const scene = new THREE.Group();
        for (const n of gltf.nodes ?? []) {
          const g = new THREE.Group();
          g.name = n.name ?? '';
          const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
          m.material.name = 'Mat_Primary';
          g.add(m);
          scene.add(g);
        }
        onLoad({ scene });
      } catch (err) {
        onError?.(err);
      }
    }
  }
  return { GLTFLoader };
});

describe('Android 3D WebGL2 resilience', () => {
  test('buildWebGL2ContextTiers defaults preserveDrawingBuffer=false and degrades antialias -> stencil -> alpha', () => {
    const tiers = buildWebGL2ContextTiers(false);
    expect(tiers.length).toBeGreaterThanOrEqual(4);
    expect(tiers[0]).toMatchObject({
      antialias: true,
      alpha: true,
      stencil: true,
      preserveDrawingBuffer: false,
      powerPreference: 'default',
    });
    expect(tiers[1]).toMatchObject({ antialias: false, alpha: true, stencil: true });
    expect(tiers[2]).toMatchObject({ antialias: false, alpha: true, stencil: false });
    expect(tiers[3]).toMatchObject({ antialias: false, alpha: false, stencil: false });
  });

  test('createResilientWebGLContext falls back cleanly when Android GPU rejects antialias+stencil', () => {
    const attempts: WebGLContextAttributes[] = [];
    const mockCtx = {
      isContextLost: () => false,
      getContextAttributes: () => ({
        antialias: false,
        alpha: true,
        stencil: false,
        depth: true,
        preserveDrawingBuffer: false,
      }),
    } as unknown as WebGL2RenderingContext;

    const fakeCanvas = {
      getContext: (type: string, attrs?: WebGLContextAttributes) => {
        expect(type).toBe('webgl2');
        if (attrs) attempts.push({ ...attrs });
        // Simulate Adreno/Mali rejecting antialias or stencil combinations
        if (attrs?.antialias || attrs?.stencil) return null;
        return mockCtx;
      },
    } as unknown as HTMLCanvasElement;

    const res = createResilientWebGLContext(fakeCanvas, { preserveDrawingBuffer: false });
    expect(res.context).toBe(mockCtx);
    expect(res.tierIndex).toBe(2);
    expect(res.hasStencil).toBe(false);
    expect(res.hasAlpha).toBe(true);
    expect(res.antialias).toBe(false);
    expect(attempts.length).toBe(3);
  });

  test('createResilientWebGLContext falls back to opaque tier when alpha is rejected', () => {
    const mockCtx = {
      isContextLost: () => false,
      getContextAttributes: () => ({
        antialias: false,
        alpha: false,
        stencil: false,
        depth: true,
        preserveDrawingBuffer: false,
      }),
    } as unknown as WebGL2RenderingContext;

    const fakeCanvas = {
      getContext: (_type: string, attrs?: WebGLContextAttributes) =>
        attrs?.alpha ? null : mockCtx,
    } as unknown as HTMLCanvasElement;

    const res = createResilientWebGLContext(fakeCanvas, { preserveDrawingBuffer: false });
    expect(res.hasAlpha).toBe(false);
    expect(res.hasStencil).toBe(false);
    expect(res.tierIndex).toBe(3);
  });

  test('createResilientWebGLContext throws an actionable error when WebGL2 is completely unavailable', () => {
    const fakeCanvas = {
      getContext: () => null,
    } as unknown as HTMLCanvasElement;

    expect(() => createResilientWebGLContext(fakeCanvas)).toThrow(/WebGL2 is unavailable/i);
  });

  test('buildFallbackUvArray synthesizes zeroed UV coordinates for untextured GLB meshes', () => {
    const uvs = buildFallbackUvArray(4);
    expect(uvs.length).toBe(8);
    expect(Array.from(uvs)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });

  test('buildSmoothNormalArrays never emits zero-length normals when color/normal attributes are missing or zero', () => {
    const zeroNorms: NumericAttributeLike = {
      count: 3,
      itemSize: 3,
      getX: () => 0,
      getY: () => 0,
      getZ: () => 0,
    };

    const fromZero = buildSmoothNormalArrays(3, null, zeroNorms, true);
    for (let i = 0; i < 3; i++) {
      const len = Math.hypot(
        fromZero.smoothArr[i * 3],
        fromZero.smoothArr[i * 3 + 1],
        fromZero.smoothArr[i * 3 + 2]
      );
      expect(len).toBeCloseTo(1, 4);
    }

    const fromMissing = buildSmoothNormalArrays(2, null, null, true);
    for (let i = 0; i < 2; i++) {
      expect(fromMissing.smoothArr[i * 3 + 1]).toBe(1);
      expect(fromMissing.weightArr[i]).toBe(1);
    }
  });

  test('drawRoundedRect falls back cleanly when ctx.roundRect is absent on older Android WebViews', () => {
    const ops: string[] = [];
    const fakeCtx = {
      moveTo: () => ops.push('moveTo'),
      lineTo: () => ops.push('lineTo'),
      arcTo: () => ops.push('arcTo'),
      closePath: () => ops.push('closePath'),
    } as unknown as CanvasRenderingContext2D;

    drawRoundedRect(fakeCtx, 10, 20, 100, 60, [8, 8, 20, 20]);
    expect(ops.filter((o) => o === 'arcTo')).toHaveLength(4);
    expect(ops[0]).toBe('moveTo');
    expect(ops[ops.length - 1]).toBe('closePath');
  });

  test('resolveAssetModuleUrl unwraps ESM default exports and uri objects cleanly', async () => {
    expect(await resolveAssetModuleUrl({ default: 'https://cdn.example.com/a.glb' })).toBe(
      'https://cdn.example.com/a.glb'
    );
    expect(await resolveAssetModuleUrl({ default: { uri: 'https://cdn.example.com/b.glb' } })).toBe(
      'https://cdn.example.com/b.glb'
    );
  });

  test('fetchGlbArrayBuffer accepts valid glTF binary magic and rejects HTML 404 or non-OK HTTP responses', async () => {
    const origFetch = global.fetch;
    try {
      const validBuf = new ArrayBuffer(16);
      const dv = new DataView(validBuf);
      dv.setUint32(0, 0x46546c67, true);
      dv.setUint32(4, 2, true);
      dv.setUint32(8, 16, true);

      expect(assertValidGlbArrayBuffer(validBuf)).toBe(validBuf);

      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        arrayBuffer: async () => validBuf,
      }) as unknown as typeof fetch;

      const got = await fetchGlbArrayBuffer('https://example.com/model.glb');
      expect(got.byteLength).toBe(16);

      const htmlBuf = new TextEncoder().encode('<!DOCTYPE html><html></html>').buffer;
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        arrayBuffer: async () => htmlBuf,
      }) as unknown as typeof fetch;
      await expect(fetchGlbArrayBuffer('https://example.com/missing.glb')).rejects.toThrow(
        /not valid glTF\/GLB/i
      );

      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 404,
      }) as unknown as typeof fetch;
      await expect(fetchGlbArrayBuffer('https://example.com/missing.glb')).rejects.toThrow(
        /HTTP 404/i
      );
    } finally {
      global.fetch = origFetch;
    }
  });
});

function buildMinimalGlbBuffer(nodeNames: string[]): ArrayBuffer {
  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: nodeNames.map((_, idx) => idx) }],
    nodes: nodeNames.map((name) => ({ name })),
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
  const paddedLen = (jsonBytes.byteLength + 3) & ~3;
  const totalLen = 12 + 8 + paddedLen;
  const buf = new ArrayBuffer(totalLen);
  const dv = new DataView(buf);
  dv.setUint32(0, 0x46546c67, true); // 'glTF'
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLen, true);
  dv.setUint32(12, paddedLen, true);
  dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
  const out = new Uint8Array(buf, 20, paddedLen);
  out.fill(0x20);
  out.set(jsonBytes);
  return buf;
}

function createMockRigContext() {
  const rootGroup = new THREE.Group();
  const head = new THREE.Bone();
  head.name = 'Head';
  const spine = new THREE.Bone();
  spine.name = 'Spine';
  const armL = new THREE.Bone();
  armL.name = 'Arm_L';
  const armR = new THREE.Bone();
  armR.name = 'Arm_R';
  rootGroup.add(spine);
  spine.add(head);
  spine.add(armL);
  spine.add(armR);
  rootGroup.updateMatrixWorld(true);

  const bonesByName = new Map<string, THREE.Bone>([
    ['Head', head],
    ['Spine', spine],
    ['Arm_L', armL],
    ['Arm_R', armR],
  ]);

  return {
    ctx: {
      characterId: 'orange_tabby' as const,
      bonesByName,
      rootGroup,
      drawSize: new THREE.Vector2(512, 512),
      outlinePx: 2.5,
      showOutlines: true,
      wireframe: false,
    },
    head,
    spine,
    rootGroup,
  };
}

describe('3D Procedural 1-1..1-5 Cosmetics & Cosmetic3DManager syncAll Resilience', () => {
  const origFetch = global.fetch;

  afterEach(() => {
    global.fetch = origFetch;
    setCosmeticPackUrlResolver(null);
  });

  test('all 8 new 1-1..1-5 critter-inspired cosmetics build toon-ready procedural 3D meshes with smooth normals', () => {
    expect(PROCEDURAL_COSMETIC_3D_IDS).toHaveLength(8);
    for (const id of PROCEDURAL_COSMETIC_3D_IDS) {
      const def = COSMETICS_BY_ID[id];
      expect(def).toBeDefined();
      const tpl = getProceduralCosmetic3DTemplate(id);
      expect(tpl).not.toBeNull();
      expect(tpl!.name).toBe(`Item_${id}`);

      let meshCount = 0;
      tpl!.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.isMesh) {
          meshCount += 1;
          expect(mesh.geometry.attributes.position.count).toBeGreaterThan(0);
          expect(mesh.geometry.attributes.aSmoothNormal).toBeDefined();
          expect(mesh.geometry.attributes.aOutlineWeight).toBeDefined();
        }
      });
      expect(meshCount).toBeGreaterThanOrEqual(3);
    }
  });

  test('Cosmetic3DManager mounts all 8 procedural cosmetics when absent from GLB pack, applies swatches, and tracks hasEquippedEyewear via mounted state', async () => {
    const emptyPackBuf = buildMinimalGlbBuffer(['Item_placeholder_only']);
    setCosmeticPackUrlResolver(async (slot) => `https://mock.local/cosmetics-${slot}.glb`);
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => emptyPackBuf.slice(0),
    }) as unknown as typeof fetch;

    const mgr = new Cosmetic3DManager();
    const { ctx, head, spine } = createMockRigContext();
    mgr.bindRig(ctx);

    // An unknown/unmounted eyewear ID must NOT report hasEquippedEyewear() === true
    await new Promise<void>((resolve) => {
      mgr.setLoadout({ eyewear: 'nonexistent_shades' }, undefined, resolve);
    });
    expect(mgr.hasEquippedEyewear()).toBe(false);

    // Mount every one of the 8 new 1-1..1-5 cosmetics and verify socket placement + live swatch recoloring
    for (const id of PROCEDURAL_COSMETIC_3D_IDS) {
      const def = COSMETICS_BY_ID[id];
      const slot: CosmeticSlot = def.slot;
      const altSwatch = def.swatches?.[1]?.colors ?? def.defaultColors;

      await new Promise<void>((resolve) => {
        mgr.setLoadout({ [slot]: id }, { [slot]: altSwatch }, resolve);
      });

      expect(mgr.isSlotMounted(slot)).toBe(true);
      const expectedParent = slot === 'hat' || slot === 'eyewear' ? head : spine;
      const mountedAnchor = expectedParent.getObjectByName(`Cosmetic_${slot}_${id}`);
      expect(mountedAnchor).toBeDefined();

      if (slot === 'eyewear') {
        expect(mgr.hasEquippedEyewear()).toBe(true);
      } else {
        expect(mgr.hasEquippedEyewear()).toBe(false);
      }

      if (slot === 'cape') {
        // Both lily_pad_cloak and pond_frog_pack reparent their FrontMount onto spineBone
        expect(spine.getObjectByName(`Cosmetic_${slot}_Front`)).toBeDefined();
      }

      // Verify swatch primary color was applied in 2D-cel ShaderMaterial (`uBaseColor`)
      const expectedPrimary = new THREE.Color(altSwatch.primary);
      let matchedSwatchColor = false;
      mountedAnchor!.traverse((node) => {
        const mesh = node as THREE.Mesh;
        const mat = mesh.material as THREE.ShaderMaterial | undefined;
        const baseColor = mat?.uniforms?.uBaseColor?.value as THREE.Color | undefined;
        if (
          baseColor &&
          Math.abs(baseColor.r - expectedPrimary.r) < 0.01 &&
          Math.abs(baseColor.g - expectedPrimary.g) < 0.01 &&
          Math.abs(baseColor.b - expectedPrimary.b) < 0.01
        ) {
          matchedSwatchColor = true;
        }
      });
      expect(matchedSwatchColor).toBe(true);
    }

    // Also verify procedural cosmetics mount inverted-hull 2D ink outline meshes
    const { ctx: outlineCtx, head: outlineHead } = createMockRigContext();
    mgr.bindRig(outlineCtx);
    const bunnyDef = COSMETICS_BY_ID.bunny_ears_headband;
    const bunnySwatch = bunnyDef.swatches?.[1]?.colors ?? bunnyDef.defaultColors;
    await new Promise<void>((resolve) => {
      mgr.setLoadout({ hat: 'bunny_ears_headband' }, { hat: bunnySwatch }, resolve);
    });
    expect(mgr.isSlotMounted('hat')).toBe(true);
    const bunnyAnchor = outlineHead.getObjectByName('Cosmetic_hat_bunny_ears_headband');
    expect(bunnyAnchor).toBeDefined();
    let hasOutlineMesh = false;
    bunnyAnchor!.traverse((node) => {
      if (node.name.endsWith('_Outline')) hasOutlineMesh = true;
    });
    expect(hasOutlineMesh).toBe(true);

    mgr.dispose();
  });

  test('Cosmetic3DManager.syncAll() uses Promise.allSettled so one failed pack fetch never rejects or blanks other slots', async () => {
    const hatPackBuf = buildMinimalGlbBuffer(['Item_propeller_beanie']);
    setCosmeticPackUrlResolver(async (slot) => `https://mock.local/cosmetics-${slot}.glb`);
    global.fetch = jest.fn(async (url: RequestInfo | URL) => {
      const href = String(url);
      if (href.includes('cosmetics-eyewear.glb')) {
        throw new Error('Simulated Android network timeout');
      }
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => hatPackBuf.slice(0),
      } as Response;
    }) as unknown as typeof fetch;

    const mgr = new Cosmetic3DManager();
    const { ctx } = createMockRigContext();
    mgr.bindRig(ctx);

    // Equip a GLB-missing eyewear ('cool_shades' has no procedural fallback) alongside a procedural hat ('bunny_ears_headband')
    // and procedural neckwear ('clover_leaf_collar'): the rejected eyewear pack must NOT reject or blank hat/neck!
    await new Promise<void>((resolve) => {
      mgr.setLoadout(
        {
          hat: 'bunny_ears_headband',
          neck: 'clover_leaf_collar',
          eyewear: 'cool_shades',
        },
        undefined,
        resolve
      );
    });

    expect(mgr.isSlotMounted('hat')).toBe(true);
    expect(mgr.isSlotMounted('neck')).toBe(true);
    expect(mgr.isSlotMounted('eyewear')).toBe(false);
    expect(mgr.hasEquippedEyewear()).toBe(false);

    // Meanwhile, a procedural eyewear ('sunbeam_shades') still mounts cleanly even if the eyewear GLB fetch fails!
    await new Promise<void>((resolve) => {
      mgr.setLoadout({ eyewear: 'sunbeam_shades' }, undefined, resolve);
    });
    expect(mgr.isSlotMounted('eyewear')).toBe(true);
    expect(mgr.hasEquippedEyewear()).toBe(true);

    mgr.dispose();
  });
});
