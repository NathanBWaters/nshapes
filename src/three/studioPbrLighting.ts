/**
 * Pristine Studio Toy & Plush PBR Lighting Engine for NShapes 3D Characters & Cosmetics.
 *
 * Replaces flat 1-step camera-locked cel shading with an airy sunlit Nintendo / Duolingo /
 * Pop Mart studio showcase pipeline built natively on Three.js WebGL2:
 *   - Custom Warm Airy Studio Softbox PMREM environment (crisp specular catchlights on
 *     vinyl, glass shades, and brushed 24k gold — zero dark-room muddiness or external HDRIs!)
 *   - Balanced 3-Point + Hemisphere Studio Rig with real `PCFSoftShadowMap` self-shadowing
 *     (head -> chest, hat brim -> forehead, ears -> crown, snout -> chin, character -> floor)
 *   - True tactile material separation: Flocked Matte Plush fur, Soft Matte-Satin Vinyl,
 *     Satin-Gloss beaks/snouts/claws/gills, Brushed 24k Gold, Satin Steel, Glossy Glass,
 *     and Woven Felt fabrics
 *   - Lightweight `onBeforeCompile` stylized subsurface warmth, directional upper-edge
 *     Fresnel rim pop, and procedural foot/neck crevice AO
 *   - Dual-layer Gaussian contact AO shadow puddle + real directional floor shadow
 */
import * as THREE from 'three';
import type { CosmeticColorSet, RigCharacterId } from '@/rig/types';

export type Character3DRenderMode = 'studio' | 'toon';

/** Smooth/aquatic/shelled critters rendered as soft matte-satin designer vinyl figurines. */
const VINYL_SPECIES = new Set<RigCharacterId>([
  'axolotl',
  'plump_pig',
  'crafty_platypus',
  'emperor_penguin',
  'cairn_turtle',
]);

export interface StudioLightingRig {
  group: THREE.Group;
  keyLight: THREE.DirectionalLight;
  fillLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  contactShadow: THREE.Mesh;
  shadowFloor: THREE.Mesh;
  dispose: () => void;
}

export interface StylizedPbrEnhancement {
  /** Subtle warm subsurface scattering along grazing curves (eliminates muddy grey shadows). */
  sssStrength: number;
  /** Crisp studio silhouette upper-edge Fresnel rim highlight. */
  rimStrength: number;
  /** Tint hex for the studio rim highlight. */
  rimColorHex: string;
  /** Procedural soft ambient occlusion near the feet (`y < 0.22`). */
  footAo: number;
  /** Procedural soft ambient occlusion under the chin/neck crease on the torso. */
  neckAo: number;
  /** Gentle chroma preservation multiplier (>1.0 keeps cheerful toy saturation). */
  chroma: number;
}

/**
 * Synthesizes an airy, sunlit warm-pastel studio softbox PMREM cube map directly on the GPU
 * (zero network requests, zero HDR assets, ~2ms startup once per WebGL context).
 *
 * Uses airy `#DCD6CC` studio bounce walls + bright overhead softbox + cool sky fill panel +
 * warm golden rim strip so pastel pinks/oranges stay luminous while gold & glass still pop.
 */
export function createWarmStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture | null {
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    // Airy warm-stone studio ambient dome (bright enough to prevent muddy reflections on pastel vinyl,
    // yet rich enough that 2.5x–3.2x softboxes create crisp specular catchlights on gold & shades!)
    envScene.background = new THREE.Color('#D5CEC2');

    const disposables: (THREE.BufferGeometry | THREE.Material)[] = [];
    const addSoftbox = (
      colorHex: string,
      intensity: number,
      pos: readonly [number, number, number],
      scale: readonly [number, number, number],
      rotX: number,
      rotY: number
    ) => {
      const geo = new THREE.PlaneGeometry(1, 1);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorHex).multiplyScalar(intensity),
        side: THREE.DoubleSide,
      });
      disposables.push(geo, mat);
      const panel = new THREE.Mesh(geo, mat);
      panel.position.set(pos[0], pos[1], pos[2]);
      panel.scale.set(scale[0], scale[1], scale[2]);
      panel.rotation.set(rotX, rotY, 0);
      envScene.add(panel);
    };

    // 1. Overhead-left main warm key softbox (gives iconic soft curved toy catchlight!)
    addSoftbox('#FFFBF2', 2.8, [-2.0, 4.4, 2.8], [4.2, 3.0, 1], Math.PI / 2.7, 0.42);
    // 2. Clean cool-sky right side reflector (separates shadowed cheeks cleanly!)
    addSoftbox('#CBE4FF', 1.55, [4.6, 2.2, 1.4], [3.6, 3.2, 1], 0, -Math.PI / 2.3);
    // 3. Crisp warm-gold back-right rim strip (makes gold crowns, lenses & ear rims sparkle!)
    addSoftbox('#FFE6BC', 3.0, [2.4, 2.6, -4.2], [4.4, 2.4, 1], 0.24, Math.PI * 0.82);
    // 4. Secondary cool-ivory back-left rim kicker
    addSoftbox('#DFEEFF', 1.65, [-3.6, 2.4, -3.5], [2.8, 2.4, 1], 0.2, -Math.PI * 0.78);
    // 5. Warm cream bounce floor (fills chin & belly underside with cozy sunlit bounce!)
    addSoftbox('#F6E2C4', 1.25, [0, -3.2, 0], [10, 10, 1], -Math.PI / 2, 0);

    const rt = pmrem.fromScene(envScene, 0.036);
    pmrem.dispose();
    for (const d of disposables) d.dispose();
    return rt.texture;
  } catch {
    return null;
  }
}

/**
 * Dual-layer radial Gaussian contact AO shadow directly under the character's feet.
 * Soft dark contact puddle right under soles + wide gentle ambient falloff — never a flat disc!
 */
export function createSoftContactShadowMesh(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(1.52, 1.52);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color('#5A3A28') },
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
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        p.y *= 1.16;
        float d = length(p);
        float tight = exp(-d * d * 9.5) * 0.30;
        float wide = exp(-d * d * 2.5) * 0.12;
        float alpha = clamp(tight + wide, 0.0, 0.44) * (1.0 - smoothstep(0.72, 1.0, d));
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0.002, 0.01);
  mesh.renderOrder = 0;
  return mesh;
}

/**
 * Builds the balanced 3-point + hemisphere studio lighting rig & real shadow floor.
 * World-space lighting ensures softbox highlights and rim lights glide naturally across
 * cheeks, ears, snouts, and gold crowns as the player drags to orbit the character!
 */
export function createStudioLightingRig(shadowMapSize = 512): StudioLightingRig {
  const group = new THREE.Group();
  group.name = '__StudioLightingRig';

  // Bright, airy sky-to-warm-parchment hemisphere fill (keeps pastel shadows cheerful & clean!)
  const hemiLight = new THREE.HemisphereLight('#FFFFFF', '#FFDFC2', 0.86);
  group.add(hemiLight);

  // Warm sunlit studio key light casting real soft shadows onto neck, chest, forehead & floor!
  const keyLight = new THREE.DirectionalLight('#FFF9F0', 1.38);
  keyLight.position.set(-2.1, 3.6, 3.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 11.5;
  keyLight.shadow.camera.left = -1.25;
  keyLight.shadow.camera.right = 1.25;
  keyLight.shadow.camera.top = 1.75;
  keyLight.shadow.camera.bottom = -0.35;
  keyLight.shadow.bias = -0.0006;
  keyLight.shadow.normalBias = 0.018;
  keyLight.shadow.radius = 4.2;
  group.add(keyLight);

  // Subtle cool-sky side fill light (carves gentle 3D volume on the opposite cheek!)
  const fillLight = new THREE.DirectionalLight('#D6EBFF', 0.40);
  fillLight.position.set(2.8, 1.5, 1.9);
  group.add(fillLight);

  // Crisp golden studio back-rim light (lifts the 3D silhouette off the warm cream stage!)
  const rimLight = new THREE.DirectionalLight('#FFF0D4', 0.96);
  rimLight.position.set(2.1, 2.6, -2.9);
  group.add(rimLight);

  const contactShadow = createSoftContactShadowMesh();
  group.add(contactShadow);

  const floorGeo = new THREE.PlaneGeometry(3.2, 3.2);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.ShadowMaterial({
    color: new THREE.Color('#5A3A28'),
    opacity: 0.14,
  });
  floorMat.depthWrite = false;
  const shadowFloor = new THREE.Mesh(floorGeo, floorMat);
  shadowFloor.receiveShadow = true;
  shadowFloor.position.set(0, 0.001, 0);
  shadowFloor.renderOrder = 0;
  group.add(shadowFloor);

  return {
    group,
    keyLight,
    fillLight,
    rimLight,
    hemiLight,
    contactShadow,
    shadowFloor,
    dispose: () => {
      keyLight.shadow.map?.dispose();
      contactShadow.geometry.dispose();
      (contactShadow.material as THREE.Material).dispose();
      shadowFloor.geometry.dispose();
      (shadowFloor.material as THREE.Material).dispose();
    },
  };
}

/**
 * Enhances a `MeshPhysicalMaterial` with lightweight Pixar/Nintendo toy shading cues:
 *   1. Warm subsurface edge glow (prevents pastel pink/orange/cream shadows from turning grey)
 *   2. Directional upper-edge Fresnel rim highlight (lifts silhouette off the stage)
 *   3. Subtle procedural foot-base & neck-crease ambient occlusion
 *   4. Gentle chroma preservation
 */
export function applyStylizedToyPBR(
  mat: THREE.MeshPhysicalMaterial,
  opts: StylizedPbrEnhancement
): void {
  const rimColor = new THREE.Color(opts.rimColorHex);
  mat.customProgramCacheKey = () =>
    `nshapes_toy_pbr_${opts.footAo > 0 ? 1 : 0}_${opts.neckAo > 0 ? 1 : 0}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSssStrength = { value: opts.sssStrength };
    shader.uniforms.uRimStrength = { value: opts.rimStrength };
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uFootAo = { value: opts.footAo };
    shader.uniforms.uNeckAo = { value: opts.neckAo };
    shader.uniforms.uChroma = { value: opts.chroma };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocalPosToy;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocalPosToy = position;');

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uSssStrength;
         uniform float uRimStrength;
         uniform vec3 uRimColor;
         uniform float uFootAo;
         uniform float uNeckAo;
         uniform float uChroma;
         varying vec3 vLocalPosToy;`
      )
      .replace(
        '#include <dithering_fragment>',
        `
          vec3 nV = normalize(vNormal);
          vec3 vD = normalize(vViewPosition);
          float ndv = max(dot(nV, vD), 0.0);
          float fresnel = pow(1.0 - ndv, 3.1);
          float upMask = smoothstep(-0.20, 0.72, nV.y);
          float sideRim = smoothstep(-0.15, 0.65, nV.x * 0.35 + nV.y * 0.75);

          // Warm subsurface edge glow -> keeps pinks rosy, oranges tangerine, blues crisp!
          vec3 sssTint = diffuseColor.rgb * vec3(1.18, 0.90, 0.76);
          gl_FragColor.rgb += sssTint * fresnel * uSssStrength * (0.38 + 0.62 * upMask);

          // Crisp directional studio silhouette rim pop
          gl_FragColor.rgb += uRimColor * fresnel * sideRim * uRimStrength;

          // Soft procedural foot-contact & chin/neck-crease ambient occlusion
          if (uFootAo > 0.001) {
            float fAo = mix(1.0 - uFootAo, 1.0, smoothstep(0.0, 0.22, vLocalPosToy.y));
            gl_FragColor.rgb *= fAo;
          }
          if (uNeckAo > 0.001) {
            float nAo = 1.0 - uNeckAo * smoothstep(0.54, 0.68, vLocalPosToy.y) * smoothstep(-0.30, 0.30, vLocalPosToy.z);
            gl_FragColor.rgb *= nAo;
          }

          // Vibrant toy chroma preservation
          float lum = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          gl_FragColor.rgb = mix(vec3(lum), gl_FragColor.rgb, uChroma);

          #include <dithering_fragment>
        `
      );
  };
}

export interface CharacterStudioMaterialArgs {
  characterId: RigCharacterId;
  meshName: string;
  baseHex: string;
  diffuseMap: THREE.Texture | null;
  wireframe?: boolean;
}

/**
 * Builds a tactile Studio Toy PBR `MeshPhysicalMaterial` tailored to each fighter & anatomical part:
 *   - Smooth/aquatic species -> Soft Matte-Satin Designer Vinyl (zero oily plastic!)
 *   - Furry critters -> Soft Flocked Matte Plush with saturated warm velvet sheen
 *   - Beaks, snouts, hooves, claws, gills, gems -> Crisp Satin-Gloss accent contrast
 */
export function createCharacterStudioMaterial({
  characterId,
  meshName,
  baseHex,
  diffuseMap,
  wireframe = false,
}: CharacterStudioMaterialArgs): THREE.MeshPhysicalMaterial {
  const isVinyl = VINYL_SPECIES.has(characterId);
  const isBody = meshName === 'Char_Body' || meshName === 'Axolotl_Body';
  const isGillOrFin =
    meshName === 'Axolotl_Gills_Fin' ||
    meshName === 'Axolotl_Tail_Fin' ||
    meshName === 'Axolotl_Gills_Stalk';
  const isGlossFeature =
    meshName === 'Char_Beak' ||
    meshName.includes('Snout') ||
    meshName.includes('Nostril') ||
    meshName.includes('Claw') ||
    meshName.includes('Hoof') ||
    meshName.includes('Gem') ||
    isGillOrFin;

  const tintRef = new THREE.Color(baseHex);
  const baseColor = diffuseMap ? new THREE.Color('#FFFFFF') : tintRef.clone();
  // Saturated warm velvet sheen (keeps rich hue without white milky bleaching!)
  const satSheen = tintRef.clone().lerp(new THREE.Color('#FFE8CC'), 0.24);

  const mat = new THREE.MeshPhysicalMaterial({
    color: baseColor,
    map: diffuseMap,
    // Soft Matte-Satin Vinyl (0.50) vs Flocked Matte Plush (0.80) vs Satin-Gloss Feature (0.30)
    roughness: isGlossFeature ? 0.30 : isVinyl ? 0.50 : 0.80,
    metalness: 0.0,
    clearcoat: isGlossFeature ? 0.45 : isVinyl ? 0.16 : 0.0,
    clearcoatRoughness: isGlossFeature ? 0.20 : 0.34,
    sheen: isGlossFeature ? 0.14 : isVinyl ? 0.24 : 0.44,
    sheenRoughness: isVinyl ? 0.50 : 0.64,
    sheenColor: satSheen,
    envMapIntensity: isGlossFeature ? 0.78 : isVinyl ? 0.52 : 0.38,
    wireframe,
  });

  applyStylizedToyPBR(mat, {
    sssStrength: isGillOrFin ? 0.30 : isVinyl ? 0.19 : 0.14,
    rimStrength: isGillOrFin ? 0.22 : 0.17,
    rimColorHex: '#FFF5E0',
    footAo: isBody ? 0.15 : 0.0,
    neckAo: isBody ? 0.10 : 0.0,
    chroma: 1.11,
  });

  return mat;
}

/**
 * Builds a softly-lit Studio FaceDecal material so blush & eye whites naturally follow
 * the 3D head's soft curvature and receive hat-brim cast shadows while keeping ink crisp!
 */
export function createStudioFaceMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map,
    emissive: new THREE.Color('#FFFFFF'),
    emissiveMap: map,
    emissiveIntensity: 0.36,
    roughness: 0.48,
    metalness: 0.0,
    transparent: true,
    alphaTest: 0.02,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
}

const GOLD_ITEMS = new Set([
  'royal_crown',
  'champion_trophy',
  'golden_halo',
  'monocle',
  'magic_wand',
  'star_bandana',
  'gecko_goggles',
]);

const STEEL_ITEMS = new Set(['viking_helm', 'jet_pack', 'knight_tunic']);

const GLOSSY_PLASTIC_ITEMS = new Set([
  'cool_shades',
  'sunbeam_shades',
  'heart_glasses',
  'starburst_shades',
  'pixel_shades',
  'scholar_glasses',
  'cyber_visor',
  'lollipop',
  'rubber_chicken',
  'propeller_beanie',
]);

export interface CosmeticStudioMaterialArgs {
  roleName: string;
  itemId: string;
  hex: string;
  alpha: number;
  palette: CosmeticColorSet;
  wireframe?: boolean;
}

/**
 * Builds tactile Studio Toy PBR materials for all 50 cosmetics with semantic surface contrast:
 *   - Brushed 24k Gold (crowns, monocles, trophies, halos, bells, buckles)
 *   - Satin Brushed Steel (viking helm, jetpack, knight armor)
 *   - Glossy Tinted Acrylic & Glass (shades, monocle lens, cyber visor, lollipop)
 *   - Soft Matte Woven Felt / Knit Wool (fedoras, beanies, scarves, capes, hoodies, vests)
 */
export function createCosmeticStudioMaterial({
  roleName,
  itemId,
  hex,
  alpha,
  wireframe = false,
}: CosmeticStudioMaterialArgs): THREE.MeshPhysicalMaterial {
  const col = new THREE.Color(hex);
  const isWarmGoldHue = col.r > 0.68 && col.g > 0.46 && col.b < 0.46;
  const isGold =
    roleName === 'Mat_Gold' ||
    (GOLD_ITEMS.has(itemId) &&
      (roleName === 'Mat_Primary' || roleName === 'Mat_Accent') &&
      isWarmGoldHue);
  const isSteel =
    roleName === 'Mat_Steel' || (STEEL_ITEMS.has(itemId) && roleName === 'Mat_Primary');
  const isGlass = roleName === 'Mat_Glass' || alpha < 0.99;
  const isGlossyPlastic =
    GLOSSY_PLASTIC_ITEMS.has(itemId) && !isGold && !isSteel && !isGlass;
  const isMagicGlow =
    (itemId === 'magic_wand' && roleName === 'Mat_Accent') ||
    (itemId === 'golden_halo' && roleName === 'Mat_Primary');

  const mat = new THREE.MeshPhysicalMaterial({
    color: col,
    roughness: isGlass
      ? 0.06
      : isGold
        ? 0.22
        : isSteel
          ? 0.30
          : isGlossyPlastic
            ? 0.24
            : 0.80,
    metalness: isGold ? 0.86 : isSteel ? 0.74 : 0.0,
    clearcoat: isGlass ? 1.0 : isGlossyPlastic ? 0.72 : isGold ? 0.42 : 0.0,
    clearcoatRoughness: isGlass ? 0.04 : 0.18,
    sheen: !isGold && !isSteel && !isGlass && !isGlossyPlastic ? 0.44 : 0.0,
    sheenRoughness: 0.64,
    sheenColor: col.clone().lerp(new THREE.Color('#FFEBD4'), 0.24),
    emissive: isMagicGlow ? col.clone() : new THREE.Color(0x000000),
    emissiveIntensity: isMagicGlow ? 0.28 : 0.0,
    envMapIntensity: isGold || isSteel || isGlass ? 1.35 : isGlossyPlastic ? 0.80 : 0.42,
    transparent: alpha < 0.99,
    opacity: alpha,
    depthWrite: alpha >= 0.99,
    wireframe,
  });

  if (!isGold && !isSteel && !isGlass) {
    applyStylizedToyPBR(mat, {
      sssStrength: isGlossyPlastic ? 0.14 : 0.10,
      rimStrength: 0.15,
      rimColorHex: '#FFF5E0',
      footAo: 0.0,
      neckAo: 0.0,
      chroma: 1.08,
    });
  }

  return mat;
}
