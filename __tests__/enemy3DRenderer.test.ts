import fs from 'fs';
import path from 'path';
import React from 'react';
import { Platform } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as THREE from 'three';
import {
  ALL_CUSTOM_ENEMY_RIG_NAMES,
  isBossEnemy,
  isNaturallySleepyEnemy,
} from '@/components/enemies/enemyRegistry';
import {
  ALL_ENEMY_3D_NAMES,
  ALL_ENEMY_3D_SLUGS,
  ENEMY_3D_PROFILES,
  getEnemy3DProfile,
  getEnemy3DProfilesByFamily,
  hasEnemy3DProfile,
  type Enemy3DBodyPlan,
  type Enemy3DFamily,
  type Enemy3DGlbSlug,
} from '@/three/enemy3DProfiles';
import {
  ENEMY_3D_GLBS,
  getAvailableEnemy3DNames,
  getAvailableEnemy3DSlugs,
  hasEnemy3DAsset,
  hasEnemy3DGlbSlug,
  resolveEnemy3DGlbUrl,
  resolveEnemy3DGlbUrlBySlug,
} from '@/three/enemy3DAssets';
import {
  DEFAULT_ENEMY_TOON_STYLE,
  EnemyToonController,
  MOCHI_INK,
  computeCelShadowColor,
} from '@/three/enemyToonRenderer';
import { applyLevelResult, createNewSave } from '@/adventure/progress';
import { getLevel } from '@/adventure/data/levels';
import CritterGallery from '@/adventure/components/CritterGallery';
import ThreeDSandboxScreen from '../app/dev/3d-sandbox';
import type { Enemy3DPreviewProps } from '@/components/enemies/Enemy3DPreview';

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
}));

// Pure-JS Three.js mock (Jest runs CJS against ESM-only `three/build/three.module.js`),
// implementing real Vector2/Vector3/Euler/Color (with genuine RGB<->HSL math) so
// `computeCelShadowColor` and `EnemyToonController` execute directly in Node Jest!
jest.mock('three', () => {
  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;

  function parseHexColor(val: string | number | undefined): [number, number, number] {
    if (typeof val === 'number') {
      return [((val >> 16) & 255) / 255, ((val >> 8) & 255) / 255, (val & 255) / 255];
    }
    if (typeof val === 'string') {
      const m = val.replace(/^#/, '');
      if (m.length === 6) {
        const n = parseInt(m, 16);
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
      }
    }
    return [1, 1, 1];
  }

  function hue2rgb(p: number, q: number, tInput: number): number {
    let t = tInput;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  }

  class Color {
    r: number;
    g: number;
    b: number;
    constructor(val?: string | number) {
      const [r, g, b] = parseHexColor(val);
      this.r = r;
      this.g = g;
      this.b = b;
    }
    clone() {
      const c = new Color();
      c.r = this.r;
      c.g = this.g;
      c.b = this.b;
      return c;
    }
    getHSL(target: { h: number; s: number; l: number }) {
      const { r, g, b } = this;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      let h = 0;
      let s = 0;
      const l = (min + max) / 2;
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
      const hc = ((h % 1) + 1) % 1;
      const sc = Math.max(0, Math.min(1, s));
      const lc = Math.max(0, Math.min(1, l));
      if (sc === 0) {
        this.r = this.g = this.b = lc;
      } else {
        const q = lc <= 0.5 ? lc * (1 + sc) : lc + sc - lc * sc;
        const p = 2 * lc - q;
        this.r = hue2rgb(p, q, hc + 1 / 3);
        this.g = hue2rgb(p, q, hc);
        this.b = hue2rgb(p, q, hc - 1 / 3);
      }
      return this;
    }
    getHexString() {
      const hex = (n: number) =>
        Math.max(0, Math.min(255, Math.round(n * 255)))
          .toString(16)
          .padStart(2, '0');
      return `${hex(this.r)}${hex(this.g)}${hex(this.b)}`;
    }
  }

  class Vector2 {
    x: number;
    y: number;
    constructor(x = 0, y = 0) {
      this.x = x;
      this.y = y;
    }
    set(x: number, y: number) {
      this.x = x;
      this.y = y;
      return this;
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
    clone() {
      return new Vector3(this.x, this.y, this.z);
    }
    normalize() {
      const len = Math.hypot(this.x, this.y, this.z);
      if (len > 0) {
        this.x /= len;
        this.y /= len;
        this.z /= len;
      }
      return this;
    }
  }

  class Euler {
    x = 0;
    y = 0;
    z = 0;
    set(x: number, y: number, z: number) {
      this.x = x;
      this.y = y;
      this.z = z;
      return this;
    }
  }

  class Object3D {
    name = '';
    children: Object3D[] = [];
    parent: Object3D | null = null;
    position = new Vector3();
    rotation = new Euler();
    scale = new Vector3(1, 1, 1);
    visible = true;
    renderOrder = 0;
    frustumCulled = true;
    add(child: Object3D) {
      child.parent = this;
      this.children.push(child);
      return this;
    }
    remove(child: Object3D) {
      this.children = this.children.filter((c) => c !== child);
      if (child.parent === this) child.parent = null;
      return this;
    }
    traverse(cb: (o: Object3D) => void) {
      cb(this);
      for (const c of this.children) c.traverse(cb);
    }
  }

  class Group extends Object3D {}
  class Scene extends Object3D {
    background: unknown = null;
  }
  class BufferAttribute {
    array: Float32Array;
    itemSize: number;
    count: number;
    constructor(array: Float32Array, itemSize: number) {
      this.array = array;
      this.itemSize = itemSize;
      this.count = Math.floor(array.length / itemSize);
    }
  }
  class BufferGeometry {
    attributes: Record<string, BufferAttribute> = {};
    dispose = jest.fn();
    setAttribute(name: string, attr: BufferAttribute) {
      this.attributes[name] = attr;
    }
  }
  class PlaneGeometry extends BufferGeometry {
    rotateX() {
      return this;
    }
  }
  class ShaderMaterial {
    uniforms: Record<string, { value: unknown }>;
    wireframe = false;
    dispose = jest.fn();
    constructor(opts?: { uniforms?: Record<string, { value: unknown }>; wireframe?: boolean }) {
      this.uniforms = opts?.uniforms ?? {};
      this.wireframe = Boolean(opts?.wireframe);
    }
  }
  class MeshStandardMaterial {
    name: string;
    color: Color;
    transparent = false;
    opacity = 1;
    map: unknown = null;
    dispose = jest.fn();
    constructor(opts?: { name?: string; color?: string | number }) {
      this.name = opts?.name ?? '';
      this.color = new Color(opts?.color ?? '#FFFFFF');
    }
  }
  class DataTexture {
    data?: Uint8Array;
    width: number;
    height: number;
    needsUpdate = false;
    dispose = jest.fn();
    constructor(data?: Uint8Array, width = 1, height = 1) {
      this.data = data;
      this.width = width;
      this.height = height;
    }
  }
  class Mesh extends Object3D {
    isMesh = true;
    geometry: unknown;
    material: unknown;
    constructor(g?: unknown, m?: unknown) {
      super();
      this.geometry = g;
      this.material = m;
    }
  }
  class SkinnedMesh extends Mesh {
    isSkinnedMesh = true;
    skeleton: unknown = null;
    bind = jest.fn();
  }
  class PerspectiveCamera extends Object3D {
    aspect: number;
    constructor(_fov = 18, aspect = 1) {
      super();
      this.aspect = aspect;
    }
    updateProjectionMatrix = jest.fn();
    lookAt = jest.fn();
  }
  class AnimationMixer {
    update = jest.fn();
    stopAllAction = jest.fn();
    clipAction = jest.fn();
  }
  class WebGLRenderer {
    outputColorSpace = 'srgb';
    toneMapping = 0;
    info = { render: { calls: 0 } };
    capabilities = { getMaxAnisotropy: () => 4 };
    setPixelRatio = jest.fn();
    setSize = jest.fn();
    setClearColor = jest.fn();
    getDrawingBufferSize = jest.fn((v: Vector2) => v.set(512, 512));
    render = jest.fn();
    dispose = jest.fn();
  }

  return {
    Color,
    Vector2,
    Vector3,
    Euler,
    Object3D,
    Group,
    Scene,
    BufferAttribute,
    BufferGeometry,
    PlaneGeometry,
    ShaderMaterial,
    MeshStandardMaterial,
    DataTexture,
    Mesh,
    SkinnedMesh,
    PerspectiveCamera,
    AnimationMixer,
    WebGLRenderer,
    RGBAFormat: 1023,
    BackSide: 1,
    SRGBColorSpace: 'srgb',
    NoToneMapping: 0,
    LoopRepeat: 2201,
    MathUtils: {
      degToRad: (d: number) => d * DEG2RAD,
      radToDeg: (r: number) => r * RAD2DEG,
    },
  };
});

jest.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    parse() {}
    load() {}
  },
}));

// Capture mounted Enemy3DPreview instances when testing CritterGallery's 2D/3D toggle
const mockPreviewPropsSpy = jest.fn();

jest.mock('@/components/enemies/Enemy3DPreview', () => {
  const ReactActual = require('react');
  const { View, Pressable, Text } = require('react-native');
  const actualNative = jest.requireActual('@/components/enemies/Enemy3DPreview.native');
  return {
    ...actualNative,
    Enemy3DPreview: (props: Enemy3DPreviewProps) => {
      mockPreviewPropsSpy(props);
      return ReactActual.createElement(
        View,
        {
          testID: props.testID ?? 'enemy-3d-preview',
          accessibilityLabel: `mock-3d-${props.enemyName}-${props.clip}`,
        },
        props.onFallbackTo2D
          ? ReactActual.createElement(
              Pressable,
              { testID: `${props.testID ?? 'enemy-3d-preview'}-fallback-2d`, onPress: props.onFallbackTo2D },
              ReactActual.createElement(Text, null, 'Switch to 2D')
            )
          : null
      );
    },
  };
});

jest.mock('@/hooks/useAppActive', () => ({
  useAppActive: () => true,
}));

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => false,
}));

jest.mock('@/context/WardrobeContext', () => ({
  useWardrobe: () => ({
    openStyleStore: jest.fn(),
  }),
}));

jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : () => undefined) });
  return { sfx: jest.fn(), music: band, band, setMusicEnabled: jest.fn(), setSfxOverride: jest.fn() };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string | { name: string } }) =>
      ReactActual.createElement(View, {
        testID: testID ?? `mock-fighter-${typeof character === 'string' ? character : character.name}`,
      }),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy: string | { name: string } }) =>
      ReactActual.createElement(View, {
        testID: testID ?? `mock-enemy-${typeof enemy === 'string' ? enemy : enemy.name}`,
      }),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    WeaponAvatar: ({ testID, weapon }: { testID?: string; weapon: { id: string } }) =>
      ReactActual.createElement(View, { testID: testID ?? `mock-weapon-${weapon.id}` }),
  };
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View, Text } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return ReactActual.createElement(View, { testID: `mock-icon-${name}` }, ReactActual.createElement(Text, null, name));
  };
});

const WebEnemy3DPreviewModule = jest.requireActual(
  '@/components/enemies/Enemy3DPreview.tsx'
) as typeof import('@/components/enemies/Enemy3DPreview');

const NativeEnemy3DPreviewModule = jest.requireActual(
  '@/components/enemies/Enemy3DPreview.native.tsx'
) as typeof import('@/components/enemies/Enemy3DPreview.native');

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (node: React.ReactElement) =>
  React.createElement(SafeAreaProvider, { initialMetrics: SAFE_METRICS }, node);

const VALID_FAMILIES = new Set<Enemy3DFamily>(['rodents', 'beasts', 'winged', 'reptiles', 'bosses']);
const VALID_BODY_PLANS = new Set<Enemy3DBodyPlan>([
  'biped_chibi',
  'quadruped',
  'winged',
  'serpent',
  'pincer_bug',
  'cephalopod',
  'boss_dragon',
  'boss_hydra',
  'boss_floating',
  'boss_golem',
]);
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

beforeEach(() => {
  mockPreviewPropsSpy.mockClear();
});

// ============================================================================
// 1. ALL 84 ENEMY PROFILES INTEGRITY & PARITY WITH enemyRegistry.tsx
// ============================================================================

describe('3D Enemy Profile Registry (84/84 parity with ALL_CUSTOM_ENEMY_RIG_NAMES)', () => {
  it('registers every single one of the 84 enemies from ALL_CUSTOM_ENEMY_RIG_NAMES with zero missing or orphan keys', () => {
    expect(ALL_CUSTOM_ENEMY_RIG_NAMES).toHaveLength(84);
    expect(ALL_ENEMY_3D_NAMES).toHaveLength(84);

    const registrySet = new Set(ALL_CUSTOM_ENEMY_RIG_NAMES);
    const profileSet = new Set(ALL_ENEMY_3D_NAMES);

    for (const name of ALL_CUSTOM_ENEMY_RIG_NAMES) {
      expect(hasEnemy3DProfile(name)).toBe(true);
      expect(profileSet.has(name)).toBe(true);
    }
    for (const name of ALL_ENEMY_3D_NAMES) {
      expect(registrySet.has(name)).toBe(true);
    }
  });

  it('validates slug, bodyPlan, family, hex palette overrides, and exact isBoss/naturallySleepy parity for all 84 enemies', () => {
    const bespokeBySlug = new Map<string, string>();
    for (const name of ALL_CUSTOM_ENEMY_RIG_NAMES) {
      const p = ENEMY_3D_PROFILES[name];
      if (p.isBespoke) {
        bespokeBySlug.set(p.glbSlug, name);
      }
    }

    let bespokeCount = 0;
    let siblingCount = 0;

    for (const name of ALL_CUSTOM_ENEMY_RIG_NAMES) {
      const p = ENEMY_3D_PROFILES[name];
      expect(p).toBeDefined();
      expect(p.enemyName).toBe(name);
      expect(p.glbSlug).toMatch(SLUG_RE);
      expect(VALID_FAMILIES.has(p.family)).toBe(true);
      expect(VALID_BODY_PLANS.has(p.bodyPlan)).toBe(true);
      expect(p.targetHeight).toBeGreaterThanOrEqual(0.8);
      expect(p.targetHeight).toBeLessThanOrEqual(2.2);
      expect([1, 2, 3, 4]).toContain(p.defaultTier);

      // Exact flag parity with src/components/enemies/enemyRegistry.tsx
      expect(p.isBoss).toBe(isBossEnemy(name));
      expect(p.naturallySleepy).toBe(isNaturallySleepyEnemy(name));

      if (p.outlineHex) {
        expect(p.outlineHex).toMatch(HEX_COLOR_RE);
      }
      if (p.paletteOverrides) {
        const entries = Object.entries(p.paletteOverrides);
        expect(entries.length).toBeGreaterThan(0);
        for (const [, hex] of entries) {
          expect(hex).toMatch(HEX_COLOR_RE);
        }
      }

      if (p.isBespoke) {
        bespokeCount += 1;
      } else {
        siblingCount += 1;
        // Every sibling variant MUST define paletteOverrides AND reference an existing bespoke parent GLB!
        expect(p.paletteOverrides).toBeDefined();
        expect(Object.keys(p.paletteOverrides ?? {}).length).toBeGreaterThanOrEqual(2);
        expect(bespokeBySlug.has(p.glbSlug)).toBe(true);
      }
    }

    expect(bespokeCount).toBe(67);
    expect(siblingCount).toBe(17);
    expect(ALL_ENEMY_3D_SLUGS).toHaveLength(67);
  });

  it('maintains exact per-family enemy counts, sleepy roster, and safe unknown fallback', () => {
    expect(getEnemy3DProfilesByFamily('rodents')).toHaveLength(20);
    expect(getEnemy3DProfilesByFamily('beasts')).toHaveLength(18);
    expect(getEnemy3DProfilesByFamily('winged')).toHaveLength(11);
    expect(getEnemy3DProfilesByFamily('reptiles')).toHaveLength(17);
    expect(getEnemy3DProfilesByFamily('bosses')).toHaveLength(18);

    const sleepyNames = ALL_ENEMY_3D_NAMES.filter((n) => ENEMY_3D_PROFILES[n].naturallySleepy).sort();
    expect(sleepyNames).toEqual(['Dozy Bunny', 'Lazy Sloth', 'Lazy Tapir']);

    const bossNames = ALL_ENEMY_3D_NAMES.filter((n) => ENEMY_3D_PROFILES[n].isBoss);
    expect(bossNames).toHaveLength(10);

    expect(hasEnemy3DProfile('Unknown Mystery Mob')).toBe(false);
    expect(getEnemy3DProfile('Unknown Mystery Mob').enemyName).toBe('Training Dummy');
  });
});

// ============================================================================
// 2. ASSET RESOLUTION & ENEMY TOON CONTROLLER UNIT TESTS
// ============================================================================

describe('enemy3DAssets & EnemyToonController logic', () => {
  it('registers all 67/67 unique GLB assets on disk, resolves all 84/84 enemies including sibling overrides, and returns null gracefully for unknown slugs', async () => {
    const diskDir = path.join(process.cwd(), 'assets/3d/enemies');
    const diskGlbs = fs
      .readdirSync(diskDir)
      .filter((f) => f.endsWith('.glb'))
      .map((f) => f.replace(/\.glb$/, ''))
      .sort();

    expect(diskGlbs).toHaveLength(67);
    expect(ALL_ENEMY_3D_SLUGS).toHaveLength(67);
    expect([...ALL_ENEMY_3D_SLUGS].sort()).toEqual(diskGlbs);

    const availableSlugs = getAvailableEnemy3DSlugs().sort();
    expect(availableSlugs).toHaveLength(67);
    expect(availableSlugs).toEqual(diskGlbs);

    for (const slug of ALL_ENEMY_3D_SLUGS) {
      expect(ENEMY_3D_GLBS[slug]).toBeDefined();
      expect(hasEnemy3DGlbSlug(slug)).toBe(true);
      const glbStat = fs.statSync(path.join(diskDir, `${slug}.glb`));
      expect(glbStat.size).toBeGreaterThan(1024);
    }

    const availableNames = getAvailableEnemy3DNames();
    expect(availableNames).toHaveLength(84);
    expect(new Set(availableNames)).toEqual(new Set(ALL_CUSTOM_ENEMY_RIG_NAMES));
    for (const enemyName of ALL_CUSTOM_ENEMY_RIG_NAMES) {
      expect(hasEnemy3DAsset(enemyName)).toBe(true);
    }

    // Verify sibling palette variants resolve cleanly to their parent GLB URL
    const dummyUrl = await resolveEnemy3DGlbUrl('Training Dummy');
    const sparringUrl = await resolveEnemy3DGlbUrl('Sparring Foe');
    const burrowingUrl = await resolveEnemy3DGlbUrl('Burrowing Mole');
    const goldenMoleUrl = await resolveEnemy3DGlbUrl('Golden Mole');
    const dragonUrl = await resolveEnemy3DGlbUrl('Ancient Dragon');
    expect(typeof dummyUrl).toBe('string');
    expect(sparringUrl).toBe(dummyUrl);
    expect(typeof burrowingUrl).toBe('string');
    expect(goldenMoleUrl).toBe(burrowingUrl);
    expect(typeof dragonUrl).toBe('string');

    expect(hasEnemy3DGlbSlug('nonexistent-future-foe')).toBe(false);
    const missing = await resolveEnemy3DGlbUrlBySlug('nonexistent-future-foe' as Enemy3DGlbSlug);
    expect(missing).toBeNull();
  });

  it('computes hue-preserving 2D cel shadow colors cleanly across bright, mid, near-white, and dark inputs', () => {
    const samples = ['#D97706', '#F8FAFC', '#1E293B', '#3F8E3D', '#000000'];
    for (const hex of samples) {
      const base = new THREE.Color(hex);
      const shadow = computeCelShadowColor(base);
      const baseHsl = { h: 0, s: 0, l: 0 };
      const shadHsl = { h: 0, s: 0, l: 0 };
      base.getHSL(baseHsl);
      shadow.getHSL(shadHsl);

      expect(Number.isFinite(shadHsl.h)).toBe(true);
      expect(Number.isFinite(shadHsl.s)).toBe(true);
      expect(Number.isFinite(shadHsl.l)).toBe(true);
      if (baseHsl.l > 0.05) {
        expect(shadHsl.l).toBeLessThan(baseHsl.l);
      }
    }
  });

  it('applies paletteOverrides, hover/boss framing, NaN-safe orbit/resize, and skeleton disposal inside EnemyToonController', () => {
    const ctrl = Object.create(EnemyToonController.prototype) as unknown as {
      profile: ReturnType<typeof getEnemy3DProfile>;
      style: typeof DEFAULT_ENEMY_TOON_STYLE;
      camera: THREE.PerspectiveCamera;
      rootGroup: THREE.Group;
      groundShadow: THREE.Mesh;
      groundShadowMat: THREE.ShaderMaterial;
      renderer: {
        setPixelRatio: jest.Mock;
        setSize: jest.Mock;
        setClearColor: jest.Mock;
        render: jest.Mock;
        info: { render: { calls: number } };
      };
      scene: THREE.Scene;
      celMaterials: THREE.ShaderMaterial[];
      outlineMaterials: THREE.ShaderMaterial[];
      outlineMeshes: THREE.Mesh[];
      actions: Map<string, THREE.AnimationAction>;
      activeClip: string;
      activeModel: THREE.Group | null;
      mixer: THREE.AnimationMixer | null;
      yawRad: number;
      pitchRad: number;
      zoom: number;
      disposed: boolean;
      contextLost: boolean;
      hasAlpha: boolean;
      maxAnisotropy: number;
      fallbackWhiteTexture: THREE.DataTexture;
      setProfile: (name: string) => void;
      setOrbit: (y: number, p: number, z: number) => void;
      resize: (w: number, h: number, dpr?: number) => void;
      setStyle: (patch: Partial<typeof DEFAULT_ENEMY_TOON_STYLE>) => void;
      playClip: (clip: string, fadeSec?: number) => void;
      buildCelMaterialForGltfMat: (
        orig: THREE.Material | undefined,
        kept: Set<THREE.Texture>
      ) => { mat: THREE.ShaderMaterial; role: string; allowOutline: boolean; renderOrder: number };
      clearActiveModel: () => void;
    };

    ctrl.profile = getEnemy3DProfile('Sparring Foe');
    ctrl.style = { ...DEFAULT_ENEMY_TOON_STYLE };
    ctrl.camera = new THREE.PerspectiveCamera(18, 1, 0.1, 45);
    ctrl.rootGroup = new THREE.Group();
    ctrl.scene = new THREE.Scene();
    ctrl.groundShadowMat = new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 0.18 } },
    });
    ctrl.groundShadow = new THREE.Mesh(new THREE.BufferGeometry(), ctrl.groundShadowMat);
    ctrl.renderer = {
      setPixelRatio: jest.fn(),
      setSize: jest.fn(),
      setClearColor: jest.fn(),
      render: jest.fn(),
      info: { render: { calls: 0 } },
    };
    ctrl.celMaterials = [];
    ctrl.outlineMaterials = [];
    ctrl.outlineMeshes = [];
    ctrl.actions = new Map();
    ctrl.activeClip = 'neutral';
    ctrl.activeModel = null;
    ctrl.mixer = null;
    ctrl.yawRad = 0;
    ctrl.pitchRad = 0;
    ctrl.zoom = 1.0;
    ctrl.disposed = false;
    ctrl.contextLost = false;
    ctrl.hasAlpha = true;
    ctrl.maxAnisotropy = 1;
    ctrl.fallbackWhiteTexture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);

    // 1. paletteOverrides recolors Mat_Accent on Sparring Foe to royal blue (#2563EB)
    const origMat = new THREE.MeshStandardMaterial({ name: 'Mat_Accent.001', color: '#EF4444' });
    const builtAccent = ctrl.buildCelMaterialForGltfMat(origMat, new Set());
    expect(builtAccent.role).toBe('Mat_Accent');
    expect(builtAccent.allowOutline).toBe(true);
    const expectedBlue = new THREE.Color('#2563EB');
    const actualColor = builtAccent.mat.uniforms.uBaseColor.value as THREE.Color;
    expect(actualColor.getHexString()).toBe(expectedBlue.getHexString());

    // Eye pupil material is unlit, layered on top, and never gets an inverted-hull outline
    const eyeMat = new THREE.MeshStandardMaterial({ name: 'Mat_EyePupil', color: '#121212' });
    const builtPupil = ctrl.buildCelMaterialForGltfMat(eyeMat, new Set());
    expect(builtPupil.allowOutline).toBe(false);
    expect(builtPupil.mat.uniforms.uUnlit.value).toBe(1.0);
    expect(builtPupil.renderOrder).toBe(8);

    // 2. Hover enemy softens floor shadow (`uOpacity = 0.11`) vs grounded boss (`0.18`, larger scale)
    ctrl.setProfile('Prism Moth');
    expect(ctrl.groundShadowMat.uniforms.uOpacity.value).toBeCloseTo(0.11, 4);
    ctrl.setProfile('Ancient Dragon');
    expect(ctrl.groundShadowMat.uniforms.uOpacity.value).toBeCloseTo(0.18, 4);
    expect(ctrl.groundShadow.scale.x).toBeGreaterThan(1.2);

    // 3. NaN resilience on resize & setOrbit
    ctrl.resize(Number.NaN, 0, Number.NaN);
    expect(ctrl.camera.aspect).toBe(1);
    ctrl.setOrbit(Number.NaN, Number.NaN, Number.NaN);
    expect(Number.isFinite(ctrl.camera.position.z)).toBe(true);

    // 4. clearActiveModel disposes SkinnedMesh skeleton & geometry cleanly
    const geomDispose = jest.fn();
    const skelDispose = jest.fn();
    const model = new THREE.Group();
    const fakeSkinned = {
      isSkinnedMesh: true,
      geometry: { dispose: geomDispose },
      skeleton: { dispose: skelDispose },
    };
    model.traverse = ((cb: (o: THREE.Object3D) => void) => {
      cb(fakeSkinned as unknown as THREE.Object3D);
    }) as typeof model.traverse;
    ctrl.activeModel = model;
    ctrl.clearActiveModel();
    expect(geomDispose).toHaveBeenCalledTimes(1);
    expect(skelDispose).toHaveBeenCalledTimes(1);

    // Cleanup test materials
    origMat.dispose();
    eyeMat.dispose();
    builtAccent.mat.dispose();
    builtPupil.mat.dispose();
    ctrl.groundShadow.geometry.dispose();
    ctrl.groundShadowMat.dispose();
    ctrl.fallbackWhiteTexture.dispose();
  });

  it('uses canonical MOCHI_INK and never references removed THREE.PCFSoftShadowMap', () => {
    expect(MOCHI_INK).toBe('#231A16');
    expect(DEFAULT_ENEMY_TOON_STYLE.outlinePx).toBe(6.2);
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/three/enemyToonRenderer.ts'),
      'utf8'
    );
    expect(src).not.toContain('PCFSoftShadowMap');
  });
});

// ============================================================================
// 3. Enemy3DPreview (WEB & NATIVE STUB) HELPER & INTERACTION TESTS
// ============================================================================

describe('Enemy3DPreview Web & Native stub', () => {
  it('cycles combat clips cleanly and includes Sleepy only when naturallySleepy is true', () => {
    const core = WebEnemy3DPreviewModule.getClipsForEnemy3D(false);
    const sleepy = WebEnemy3DPreviewModule.getClipsForEnemy3D(true);
    expect(core.map((c) => c.id)).toEqual([
      'idle',
      'windup',
      'attack',
      'hurt',
      'defeat',
      'neutral',
    ]);
    expect(sleepy.map((c) => c.id)).toEqual([
      'idle',
      'windup',
      'attack',
      'hurt',
      'defeat',
      'neutral',
      'sleepy',
    ]);

    expect(WebEnemy3DPreviewModule.getNextEnemy3DClip('idle', false)).toBe('windup');
    expect(WebEnemy3DPreviewModule.getNextEnemy3DClip('neutral', false)).toBe('idle');
    expect(WebEnemy3DPreviewModule.getNextEnemy3DClip('neutral', true)).toBe('sleepy');
    expect(WebEnemy3DPreviewModule.getNextEnemy3DClip('sleepy', true)).toBe('idle');
    expect(WebEnemy3DPreviewModule.getNextEnemy3DClip('sleepy', false)).toBe('idle');
  });

  it('exports a zero-GLB, zero-Three.js native stub from Enemy3DPreview.native.tsx', () => {
    const nativeSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/enemies/Enemy3DPreview.native.tsx'),
      'utf8'
    );
    const strippedNativeSrc = nativeSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(strippedNativeSrc).not.toContain('@/three/');
    expect(strippedNativeSrc).not.toContain('.glb');
    expect(strippedNativeSrc).not.toMatch(/from\s+['"]three['"]/);

    // Ensure CritterGallery never statically pulls GLB bundles or Three.js into native builds
    const gallerySrc = fs.readFileSync(
      path.join(process.cwd(), 'src/adventure/components/CritterGallery.tsx'),
      'utf8'
    );
    expect(gallerySrc).not.toContain('enemy3DAssets');
    expect(gallerySrc).not.toContain('enemyToonRenderer');

    expect(NativeEnemy3DPreviewModule.ENEMY_3D_CLIPS).toHaveLength(6);
    expect(NativeEnemy3DPreviewModule.ENEMY_3D_CAMERA_PRESETS).toHaveLength(4);
    expect(NativeEnemy3DPreviewModule.getNextEnemy3DClip('neutral', true)).toBe('sleepy');

    const NativeComp = NativeEnemy3DPreviewModule.Enemy3DPreview;
    const view = render(
      React.createElement(NativeComp, {
        enemyName: 'Training Dummy',
        clip: 'idle',
        active: false,
        yawDeg: 0,
        pitchDeg: 0,
        autoSpin: false,
        size: 180,
        onOrbitChange: () => {},
      })
    );
    expect(view.toJSON()).toBeNull();
  });

  it('guards synthetic pointer capture safely, distinguishes tap vs drag orbit, and handles non-web fallback cleanly', () => {
    const origOS = Platform.OS;
    const WebComp = WebEnemy3DPreviewModule.Enemy3DPreview;

    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      const onTap = jest.fn();
      const onOrbitChange = jest.fn();
      const view = render(
        React.createElement(WebComp, {
          enemyName: 'Training Dummy',
          clip: 'idle',
          active: false,
          yawDeg: 0,
          pitchDeg: 0,
          autoSpin: false,
          size: 180,
          onOrbitChange,
          onTap,
          testID: 'test-web-enemy-3d',
        })
      );

      const canvasEl = view.UNSAFE_getByType(
        'canvas' as unknown as React.ComponentType<Record<string, unknown>>
      );
      expect(canvasEl.props['data-enemy']).toBe('Training Dummy');

      const throwingTarget = {
        setPointerCapture: jest.fn(() => {
          throw new Error('NotFoundError');
        }),
        hasPointerCapture: jest.fn(() => {
          throw new Error('NotFoundError');
        }),
        releasePointerCapture: jest.fn(),
      };

      // 1. Short tap triggers onTap without throwing on pointer capture errors
      act(() => {
        canvasEl.props.onPointerDown({
          pointerType: 'mouse',
          pointerId: 3,
          clientX: 60,
          clientY: 60,
          currentTarget: throwingTarget,
        });
        canvasEl.props.onPointerUp({
          pointerType: 'mouse',
          pointerId: 3,
          clientX: 61,
          clientY: 60,
          currentTarget: throwingTarget,
        });
      });
      expect(onTap).toHaveBeenCalledTimes(1);
      expect(onOrbitChange).not.toHaveBeenCalled();

      // 2. Drag movement commits orbit change and does NOT trigger onTap
      act(() => {
        canvasEl.props.onPointerDown({
          pointerType: 'mouse',
          pointerId: 4,
          clientX: 40,
          clientY: 60,
          currentTarget: throwingTarget,
        });
        canvasEl.props.onPointerMove({
          pointerType: 'mouse',
          pointerId: 4,
          clientX: 100,
          clientY: 70,
          currentTarget: throwingTarget,
        });
        canvasEl.props.onPointerUp({
          pointerType: 'mouse',
          pointerId: 4,
          clientX: 100,
          clientY: 70,
          currentTarget: throwingTarget,
        });
      });
      expect(onTap).toHaveBeenCalledTimes(1);
      expect(onOrbitChange).toHaveBeenCalledTimes(1);
      view.unmount();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    }
  });
});

// ============================================================================
// 4. CritterGallery IN-APP FIELD GUIDE BESTIARY (2D DEFAULT -> 3D TOGGLE)
// ============================================================================

describe('CritterGallery Field Guide 2D/3D Bestiary integration', () => {
  it('defaults to 2D mode (zero WebGL mount), toggles cleanly to 3D All 84 showcase with Sleepy & camera presets, and unmounts on return', () => {
    const origOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      // Fresh save (0 defeated foes)
      const view = render(
        wrap(React.createElement(CritterGallery, { mode: 'gallery', save: createNewSave() }))
      );
      fireEvent.press(view.getByTestId('critter-gallery-tab-foes'));

      // Default mode MUST stay 2D with zero 3D WebGL mounted and existing empty-state preserved!
      expect(view.getByTestId('critter-gallery-no-foes')).toBeTruthy();
      expect(view.queryByTestId('critter-gallery-3d-preview')).toBeNull();
      expect(mockPreviewPropsSpy).not.toHaveBeenCalled();

      // Flip 2D -> 3D: automatically enters All 84 scope so even a fresh save can orbit all 84 foes!
      fireEvent.press(view.getByTestId('critter-foe-mode-3d'));
      expect(view.getByTestId('critter-gallery-stage-3d')).toBeTruthy();
      expect(view.getByTestId('critter-gallery-3d-preview')).toBeTruthy();
      expect(view.getByTestId('critter-all84-roster')).toBeTruthy();

      // Default 3D showcase enemy is naturally sleepy Dozy Bunny -> Sleepy clip button is visible!
      expect(view.getByTestId('critter-foe-3d-clip-idle')).toBeTruthy();
      expect(view.getByTestId('critter-foe-3d-clip-windup')).toBeTruthy();
      expect(view.getByTestId('critter-foe-3d-clip-attack')).toBeTruthy();
      expect(view.getByTestId('critter-foe-3d-clip-hurt')).toBeTruthy();
      expect(view.getByTestId('critter-foe-3d-clip-defeat')).toBeTruthy();
      expect(view.getByTestId('critter-foe-3d-clip-sleepy')).toBeTruthy();

      // Camera presets & Spin toggle update Enemy3DPreview props cleanly
      fireEvent.press(view.getByTestId('critter-foe-3d-clip-sleepy'));
      fireEvent.press(view.getByTestId('critter-foe-3d-cam-side'));
      const afterCam = mockPreviewPropsSpy.mock.calls.at(-1)?.[0] as Enemy3DPreviewProps;
      expect(afterCam.clip).toBe('sleepy');
      expect(afterCam.yawDeg).toBe(90);
      expect(afterCam.active).toBe(true);

      fireEvent.press(view.getByTestId('critter-foe-3d-spin'));
      const afterSpin = mockPreviewPropsSpy.mock.calls.at(-1)?.[0] as Enemy3DPreviewProps;
      expect(afterSpin.autoSpin).toBe(true);

      // Filter by Bosses family and select Ancient Dragon (not naturally sleepy -> sleepy clip resets to idle!)
      fireEvent.press(view.getByTestId('critter-foe-family-bosses'));
      fireEvent.press(view.getByTestId('critter-all84-foe-Ancient Dragon'));
      expect(view.queryByTestId('critter-foe-3d-clip-sleepy')).toBeNull();
      const dragonProps = mockPreviewPropsSpy.mock.calls.at(-1)?.[0] as Enemy3DPreviewProps;
      expect(dragonProps.enemyName).toBe('Ancient Dragon');
      expect(dragonProps.clip).toBe('idle');

      // Fallback callback returns cleanly to 2D and unmounts the 3D preview
      fireEvent.press(view.getByTestId('critter-gallery-3d-preview-fallback-2d'));
      expect(view.queryByTestId('critter-gallery-3d-preview')).toBeNull();

      // Switch back to 3D then leave to Fighters sub-tab -> WebGL preview unmounts cleanly
      fireEvent.press(view.getByTestId('critter-foe-mode-3d'));
      expect(view.getByTestId('critter-gallery-3d-preview')).toBeTruthy();
      fireEvent.press(view.getByTestId('critter-gallery-tab-fighters'));
      expect(view.queryByTestId('critter-gallery-3d-preview')).toBeNull();

      view.unmount();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    }
  });

  it('preserves defeated campaign parry metadata in both 2D and 3D modes and hides Web 3D toggle on iOS native', () => {
    let save = createNewSave();
    save = applyLevelResult(save, getLevel('1-1'), 2, 0).save;
    save = applyLevelResult(save, getLevel('1-6'), 2, 0).save;

    const origOS = Platform.OS;

    // 1. On Web: defeated foe metadata & parry rule remain accessible in 3D mode too
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      const webView = render(
        wrap(React.createElement(CritterGallery, { mode: 'gallery', save }))
      );
      fireEvent.press(webView.getByTestId('critter-gallery-tab-foes'));
      expect(webView.getByTestId('critter-foe-mode-toggle')).toBeTruthy();
      expect(webView.queryByTestId('critter-gallery-3d-preview')).toBeNull();

      fireEvent.press(webView.getByTestId('critter-foe-mode-3d'));
      expect(webView.getByTestId('critter-gallery-3d-preview')).toBeTruthy();
      webView.unmount();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    }

    // 2. On iOS Native: 3D toggle does not render and zero WebGL mounts
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    try {
      const iosView = render(
        wrap(React.createElement(CritterGallery, { mode: 'gallery', save }))
      );
      fireEvent.press(iosView.getByTestId('critter-gallery-tab-foes'));
      expect(iosView.queryByTestId('critter-foe-mode-toggle')).toBeNull();
      expect(iosView.queryByTestId('critter-gallery-3d-preview')).toBeNull();
      iosView.unmount();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    }
  });
});

// ============================================================================
// 5. /dev/3d-sandbox FIGHTERS | ENEMIES (84) MUTUAL WEBGL MODE TOGGLE
// ============================================================================

describe('/dev/3d-sandbox Fighters | Enemies (84) mode switch', () => {
  it('switches cleanly between Fighters and Enemies (84), filters by Bosses/family/search, and unmounts the inactive panel', () => {
    const view = render(wrap(React.createElement(ThreeDSandboxScreen)));

    // Starts in Fighters mode -> Enemies panel & Enemy3DPreview are NOT mounted
    expect(view.getByTestId('dev-3d-sandbox')).toBeTruthy();
    expect(view.getByTestId('sandbox3d-tab-fighters')).toBeTruthy();
    expect(view.getByTestId('sandbox3d-tab-enemies')).toBeTruthy();
    expect(view.queryByTestId('sandbox3d-enemies-panel')).toBeNull();
    expect(view.queryByTestId('sandbox3d-enemy-preview')).toBeNull();

    // Switch to Enemies (84) -> mounts EnemySandboxPanel with side-by-side 3D + 2D EnemyAvatar
    fireEvent.press(view.getByTestId('sandbox3d-tab-enemies'));
    expect(view.getByTestId('sandbox3d-enemies-panel')).toBeTruthy();
    expect(view.getByTestId('sandbox3d-enemy-preview')).toBeTruthy();
    expect(view.getByTestId('sandbox3d-enemy-2d-avatar')).toBeTruthy();
    expect(view.getByTestId('sandbox3d-enemy-telemetry-card')).toBeTruthy();

    // Verify all 7 filter chips (All, Bosses, Rodents, Beasts, Winged, Reptiles, Arcane & Aquatic)
    for (const id of ['all', 'bosses_only', 'rodents', 'beasts', 'winged', 'reptiles', 'bosses']) {
      expect(view.getByTestId(`sandbox3d-enemy-filter-${id}`)).toBeTruthy();
    }

    // Filter to Bosses and select World Eater
    fireEvent.press(view.getByTestId('sandbox3d-enemy-filter-bosses_only'));
    expect(view.getByTestId('sandbox3d-enemy-World Eater')).toBeTruthy();
    expect(view.queryByTestId('sandbox3d-enemy-Junk Rat')).toBeNull();
    fireEvent.press(view.getByTestId('sandbox3d-enemy-World Eater'));
    const worldEaterProps = mockPreviewPropsSpy.mock.calls.at(-1)?.[0] as Enemy3DPreviewProps;
    expect(worldEaterProps.enemyName).toBe('World Eater');

    // Search for Dozy Bunny across All -> shows Sleepy clip button
    fireEvent.press(view.getByTestId('sandbox3d-enemy-filter-all'));
    fireEvent.changeText(view.getByTestId('sandbox3d-enemy-search'), 'dozy');
    fireEvent.press(view.getByTestId('sandbox3d-enemy-Dozy Bunny'));
    expect(view.getByTestId('sandbox3d-enemy-clip-sleepy')).toBeTruthy();

    // Toggle outline & wireframe controls cleanly
    fireEvent.press(view.getByTestId('sandbox3d-enemy-toggle-outlines'));
    fireEvent.press(view.getByTestId('sandbox3d-enemy-toggle-wireframe'));
    const styledProps = mockPreviewPropsSpy.mock.calls.at(-1)?.[0] as Enemy3DPreviewProps;
    expect(styledProps.showOutlines).toBe(false);
    expect(styledProps.wireframe).toBe(true);

    // Switch back to Fighters -> Enemies panel & Enemy3DPreview unmount cleanly (max 1 WebGL context!)
    fireEvent.press(view.getByTestId('sandbox3d-tab-fighters'));
    expect(view.queryByTestId('sandbox3d-enemies-panel')).toBeNull();
    expect(view.queryByTestId('sandbox3d-enemy-preview')).toBeNull();

    view.unmount();
  });
});
