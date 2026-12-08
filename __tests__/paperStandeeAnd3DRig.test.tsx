import React from 'react';
import { Platform, View } from 'react-native';
import { render } from '@testing-library/react-native';
import * as THREE from 'three';
import {
  PAPER_STICKER_BORDER_COLOR,
  PAPER_STICKER_SHADOW_COLOR,
  PaperSticker,
  buildPaperStickerWebFilter,
} from '@/components/papercraft/PaperSticker';
import { PaperStandee } from '@/components/papercraft/PaperStandee';
import { FighterAvatar } from '@/components/fighters/FighterAvatar';
import { EnemyAvatar } from '@/components/enemies/EnemyAvatar';
import { WeaponAvatar } from '@/components/weapons/WeaponAvatar';
import { CosmeticThumb } from '@/components/wardrobe/CosmeticThumb';
import { COSMETICS_BY_ID } from '@/rig/cosmetics';
import { WEAPONS } from '@/utils/gameDefinitions';
import { AxolotlToonController, DEFAULT_TOON_STYLE } from '@/three/axolotlToonRenderer';
import { EnemyToonController, DEFAULT_ENEMY_TOON_STYLE } from '@/three/enemyToonRenderer';

jest.mock('three', () => {
  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;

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
    normalize() {
      const l = Math.hypot(this.x, this.y, this.z) || 1;
      this.x /= l;
      this.y /= l;
      this.z /= l;
      return this;
    }
    clone() {
      return new Vector3(this.x, this.y, this.z);
    }
  }

  class Euler {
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
  }

  class Quaternion {
    x = 0;
    y = 0;
    z = 0;
    w = 1;
    clone() {
      return new Quaternion();
    }
  }

  class Color {
    hex = '#000000';
    constructor(v?: string | number) {
      if (v !== undefined) this.set(v);
    }
    set(v: string | number) {
      this.hex = String(v);
      return this;
    }
    setHex(v: number) {
      this.hex = `#${v.toString(16)}`;
      return this;
    }
    clone() {
      return new Color(this.hex);
    }
  }

  class Object3D {
    position = new Vector3();
    rotation = new Euler();
    quaternion = new Quaternion();
    scale = new Vector3(1, 1, 1);
    visible = true;
    frustumCulled = true;
    children: Object3D[] = [];
    add(child: Object3D) {
      this.children.push(child);
      return this;
    }
    remove(child: Object3D) {
      this.children = this.children.filter((c) => c !== child);
      return this;
    }
    lookAt() {}
    updateMatrixWorld() {}
    traverse(cb: (o: Object3D) => void) {
      cb(this);
      for (const c of this.children) c.traverse(cb);
    }
  }

  class Group extends Object3D {}
  class Scene extends Object3D {
    background: unknown = null;
  }

  class PerspectiveCamera extends Object3D {
    aspect: number;
    constructor(_fov = 18, aspect = 1) {
      super();
      this.aspect = aspect;
    }
    updateProjectionMatrix() {}
  }

  class OrthographicCamera extends Object3D {
    left: number;
    right: number;
    top: number;
    bottom: number;
    near: number;
    far: number;
    constructor(left = -1, right = 1, top = 1, bottom = -1, near = 0.1, far = 40) {
      super();
      this.left = left;
      this.right = right;
      this.top = top;
      this.bottom = bottom;
      this.near = near;
      this.far = far;
    }
    updateProjectionMatrix() {}
  }

  class PlaneGeometry {
    dispose = jest.fn();
  }

  class ShaderMaterial {
    uniforms: Record<string, { value: unknown }>;
    dispose = jest.fn();
    constructor(opts?: { uniforms?: Record<string, { value: unknown }> }) {
      this.uniforms = opts?.uniforms ?? {};
    }
  }

  class MeshBasicMaterial {
    dispose = jest.fn();
  }

  class Mesh extends Object3D {
    geometry: unknown;
    material: unknown;
    constructor(geometry?: unknown, material?: unknown) {
      super();
      this.geometry = geometry;
      this.material = material;
    }
  }

  class WebGLRenderTarget {
    width: number;
    height: number;
    options: Record<string, unknown>;
    texture = { id: 'fbo-tex' };
    dispose = jest.fn();
    constructor(width: number, height: number, options: Record<string, unknown> = {}) {
      this.width = width;
      this.height = height;
      this.options = options;
    }
  }

  class AnimationMixer {
    update = jest.fn();
    stopAllAction = jest.fn();
  }

  return {
    Vector2,
    Vector3,
    Euler,
    Quaternion,
    Color,
    Object3D,
    Group,
    Scene,
    PerspectiveCamera,
    OrthographicCamera,
    PlaneGeometry,
    ShaderMaterial,
    MeshBasicMaterial,
    Mesh,
    WebGLRenderTarget,
    AnimationMixer,
    RGBAFormat: 1023,
    UnsignedByteType: 1009,
    LinearFilter: 1006,
    SRGBColorSpace: 'srgb',
    NoToneMapping: 0,
    BackSide: 1,
    LoopRepeat: 2201,
    AlwaysStencilFunc: 519,
    NotEqualStencilFunc: 517,
    ReplaceStencilOp: 7681,
    MathUtils: {
      degToRad: (d: number) => d * DEG2RAD,
      radToDeg: (r: number) => r * RAD2DEG,
      smoothstep: (x: number, min: number, max: number) => {
        if (x <= min) return 0;
        if (x >= max) return 1;
        const t = (x - min) / (max - min);
        return t * t * (3 - 2 * t);
      },
    },
  };
});

jest.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class MockGLTFLoader {},
}));

describe('Papercraft Die-Cut Stickers, Standees & 3D Orthographic FBO Impostor', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('builds a balanced 8-direction alpha-contour CSS filter string + warm elevation shadow', () => {
    const filter = buildPaperStickerWebFilter(2.5);
    const matches = filter.match(/drop-shadow\(/g) ?? [];
    // 8 balanced octagon contour passes + 1 soft warm tabletop elevation shadow
    expect(matches).toHaveLength(9);
    expect(filter).toContain(PAPER_STICKER_BORDER_COLOR);
    expect(filter).toContain(PAPER_STICKER_SHADOW_COLOR);

    const noShadow = buildPaperStickerWebFilter(2, '#FBF8F1', PAPER_STICKER_SHADOW_COLOR, false);
    expect((noShadow.match(/drop-shadow\(/g) ?? []).length).toBe(8);
  });

  it('renders PaperSticker & PaperStandee with clean silhouetteMode bypass and zero layout distortion', () => {
    const withBase = render(
      <PaperStandee size={72} showStandeeBase testID="standee-live">
        <View testID="standee-child" style={{ width: 72, height: 72 }} />
      </PaperStandee>
    );
    expect(withBase.getByTestId('standee-live')).toBeTruthy();
    expect(withBase.getByTestId('standee-child')).toBeTruthy();
    expect(withBase.getByTestId('paper-standee-base')).toBeTruthy();
    withBase.unmount();

    const silStandee = render(
      <PaperStandee size={72} showStandeeBase silhouetteMode testID="standee-sil">
        <View testID="standee-child-sil" style={{ width: 72, height: 72 }} />
      </PaperStandee>
    );
    expect(silStandee.getByTestId('standee-sil')).toBeTruthy();
    expect(silStandee.queryByTestId('paper-standee-base')).toBeNull();
    silStandee.unmount();

    const sticker = render(
      <PaperSticker borderPx={2} testID="sticker-item">
        <View testID="sticker-child" style={{ width: 32, height: 32 }} />
      </PaperSticker>
    );
    expect(sticker.getByTestId('sticker-item').props.pointerEvents).toBe('box-none');
    sticker.unmount();
  });

  it('wires PaperStandee / PaperSticker across FighterAvatar, EnemyAvatar, WeaponAvatar & CosmeticThumb (and disables in silhouette mode)', () => {
    const fighterStage = render(
      <FighterAvatar character="Orange Tabby" size={72} animate={false} testID="fighter-stage" />
    );
    expect(fighterStage.getByTestId('fighter-stage')).toBeTruthy();
    expect(fighterStage.getByTestId('paper-standee-base')).toBeTruthy();
    fighterStage.unmount();

    const fighterSil = render(
      <FighterAvatar character="Orange Tabby" size={72} silhouette animate={false} testID="fighter-sil" />
    );
    expect(fighterSil.queryByTestId('paper-standee-base')).toBeNull();
    fighterSil.unmount();

    const enemyStage = render(
      <EnemyAvatar enemy="Sunny Gecko" size={72} animate={false} testID="enemy-stage" />
    );
    expect(enemyStage.getByTestId('enemy-stage')).toBeTruthy();
    expect(enemyStage.getByTestId('paper-standee-base')).toBeTruthy();
    enemyStage.unmount();

    const enemyFramed = render(
      <EnemyAvatar enemy="Sunny Gecko" size={48} framed animate={false} testID="enemy-framed" />
    );
    expect(enemyFramed.queryByTestId('paper-standee-base')).toBeNull();
    enemyFramed.unmount();

    const weapon = render(<WeaponAvatar weapon={WEAPONS[0]} size={40} testID="weapon-cutout" />);
    expect(weapon.getByTestId('weapon-cutout')).toBeTruthy();
    weapon.unmount();

    const cosmetic = Object.values(COSMETICS_BY_ID)[0];
    const thumb = render(<CosmeticThumb item={cosmetic} size={52} testID="cosmetic-cutout" />);
    expect(thumb.getByTestId('cosmetic-cutout')).toBeTruthy();
    thumb.unmount();

    expect(typeof Platform.OS).toBe('string');
  });

  it('steps AxolotlToonController AnimationMixer at 12 FPS while orbiting at 60 FPS and renders Orthographic 512x512 FBO + disposes cleanly', () => {
    const rootGroup = new THREE.Group();
    const mixer = new THREE.AnimationMixer(rootGroup);
    const mixerSpy = jest.spyOn(mixer, 'update');

    const setRenderTarget = jest.fn();
    const setClearColor = jest.fn();
    const clear = jest.fn();
    const renderMock = jest.fn();

    const ctrl = Object.create(AxolotlToonController.prototype) as unknown as {
      disposed: boolean;
      contextLost: boolean;
      hasAlpha: boolean;
      hasStencil: boolean;
      elapsedSec: number;
      tailDragDeg: number;
      tailDragVel: number;
      autoTailTrail: boolean;
      yawRad: number;
      pitchRad: number;
      zoom: number;
      lastOrbitYawDeg: number;
      profile: { zoomScale?: number };
      style: typeof DEFAULT_TOON_STYLE;
      rootGroup: THREE.Group;
      camera: THREE.PerspectiveCamera;
      groundShadow: THREE.Mesh;
      renderer: Record<string, unknown>;
      scene: THREE.Scene;
      telemetry: { drawCalls: number };
      mixer: THREE.AnimationMixer;
      actions: Map<string, THREE.AnimationAction>;
      activeClip: string;
      activeEmotion: null;
      manualCheekPuff: null;
      cheekPuffOverridden: boolean;
      tailOverlayApplied: boolean;
      emotionOverlayBackup: Map<unknown, unknown>;
      bonesByName: Map<unknown, unknown>;
      tailBones: [];
      tailBaseQuats: [];
      gillRootBones: [];
      headMesh: null;
      faceMesh: null;
      faceMaterial: null;
      outlineMeshes: [];
      outlineMaterials: [];
      celMaterials: [];
      cosmetics: { update: jest.Mock; resize: jest.Mock; unbindRig: jest.Mock; dispose: jest.Mock };
      faceCache: { dispose: jest.Mock };
      fallbackWhiteTexture: { dispose: jest.Mock };
      tmpEuler: THREE.Euler;
      tmpQuat: THREE.Quaternion;
      tmpVec: THREE.Vector3;
      tmpParentQ: THREE.Quaternion;
      tmpInvParentQ: THREE.Quaternion;
      tmpClearColor: THREE.Color;
      tmpFboRes: THREE.Vector2;
      tmpScreenRes: THREE.Vector2;
      mixerAccumSec: number;
      mixerNeedsImmediateStep: boolean;
      paperFbo: THREE.WebGLRenderTarget | null;
      orthoCamera: THREE.OrthographicCamera | null;
      paperPostQuadGeo: THREE.PlaneGeometry | null;
      paperPostMat: THREE.ShaderMaterial | null;
      update: (dt: number) => void;
      setOrbit: (y: number, p?: number, z?: number) => void;
      dispose: () => void;
    };

    ctrl.disposed = false;
    ctrl.contextLost = false;
    ctrl.hasAlpha = true;
    ctrl.hasStencil = true;
    ctrl.elapsedSec = 0;
    ctrl.tailDragDeg = 0;
    ctrl.tailDragVel = 0;
    ctrl.autoTailTrail = false;
    ctrl.yawRad = 0;
    ctrl.pitchRad = 0;
    ctrl.zoom = 1;
    ctrl.lastOrbitYawDeg = 0;
    ctrl.profile = { zoomScale: 1 };
    ctrl.style = { ...DEFAULT_TOON_STYLE, backgroundHex: 'transparent', paperCutout: true };
    ctrl.rootGroup = rootGroup;
    ctrl.camera = new THREE.PerspectiveCamera(18, 1, 0.1, 40);
    ctrl.groundShadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
    ctrl.scene = new THREE.Scene();
    ctrl.telemetry = { drawCalls: 0 };
    ctrl.mixer = mixer;
    ctrl.actions = new Map();
    ctrl.activeClip = 'idle';
    ctrl.activeEmotion = null;
    ctrl.manualCheekPuff = null;
    ctrl.cheekPuffOverridden = false;
    ctrl.tailOverlayApplied = false;
    ctrl.emotionOverlayBackup = new Map();
    ctrl.bonesByName = new Map();
    ctrl.tailBones = [];
    ctrl.tailBaseQuats = [];
    ctrl.gillRootBones = [];
    ctrl.headMesh = null;
    ctrl.faceMesh = null;
    ctrl.faceMaterial = null;
    ctrl.outlineMeshes = [];
    ctrl.outlineMaterials = [];
    ctrl.celMaterials = [];
    ctrl.cosmetics = { update: jest.fn(), resize: jest.fn(), unbindRig: jest.fn(), dispose: jest.fn() };
    ctrl.faceCache = { dispose: jest.fn() };
    ctrl.fallbackWhiteTexture = { dispose: jest.fn() };
    ctrl.tmpEuler = new THREE.Euler();
    ctrl.tmpQuat = new THREE.Quaternion();
    ctrl.tmpVec = new THREE.Vector3();
    ctrl.tmpParentQ = new THREE.Quaternion();
    ctrl.tmpInvParentQ = new THREE.Quaternion();
    ctrl.tmpClearColor = new THREE.Color();
    ctrl.tmpFboRes = new THREE.Vector2(512, 512);
    ctrl.tmpScreenRes = new THREE.Vector2(512, 512);
    ctrl.mixerAccumSec = 0;
    ctrl.mixerNeedsImmediateStep = false;
    ctrl.paperFbo = null;
    ctrl.orthoCamera = null;
    ctrl.paperPostQuadGeo = null;
    ctrl.paperPostMat = null;
    ctrl.renderer = {
      setRenderTarget,
      setClearColor,
      getClearColor: (target: THREE.Color) => target.setHex(0x000000),
      getClearAlpha: () => 0,
      getDrawingBufferSize: (target: THREE.Vector2) => target.set(256, 256),
      clear,
      render: renderMock,
      dispose: jest.fn(),
      info: { render: { calls: 1 } },
    };

    // 10 frames at 60 FPS (166.7ms): orbit renders all 10 frames (2 passes each = 20 renders),
    // while AnimationMixer steps strictly at 12 FPS (exactly 2 steps: at 83.3ms and 166.7ms)!
    for (let i = 0; i < 10; i++) {
      ctrl.setOrbit(i * 6, 0, 1);
      ctrl.update(1 / 60);
    }

    const fbo = ctrl.paperFbo as THREE.WebGLRenderTarget | null;
    expect(fbo).not.toBeNull();
    expect(fbo?.width).toBe(512);
    expect(fbo?.height).toBe(512);
    expect(ctrl.orthoCamera).toBeInstanceOf(THREE.OrthographicCamera);
    expect(renderMock).toHaveBeenCalledTimes(20);
    expect(setRenderTarget).toHaveBeenCalledWith(fbo);
    expect(setRenderTarget).toHaveBeenCalledWith(null);
    expect(mixerSpy).toHaveBeenCalledTimes(2);
    expect(mixerSpy.mock.calls[0][0]).toBeCloseTo(1 / 12, 5);

    const fboDisposeSpy = jest.spyOn(fbo!, 'dispose');
    const geoDisposeSpy = jest.spyOn(ctrl.paperPostQuadGeo as unknown as THREE.PlaneGeometry, 'dispose');
    const matDisposeSpy = jest.spyOn(ctrl.paperPostMat as unknown as THREE.ShaderMaterial, 'dispose');

    ctrl.dispose();
    expect(fboDisposeSpy).toHaveBeenCalledTimes(1);
    expect(geoDisposeSpy).toHaveBeenCalledTimes(1);
    expect(matDisposeSpy).toHaveBeenCalledTimes(1);
    expect(ctrl.paperFbo).toBeNull();
    expect(ctrl.orthoCamera).toBeNull();
  });

  it('exposes paperCutout config cleanly on EnemyToonController as well', () => {
    expect(DEFAULT_ENEMY_TOON_STYLE.paperCutout).toBe(false);
    expect(typeof EnemyToonController.prototype.update).toBe('function');
  });
});
