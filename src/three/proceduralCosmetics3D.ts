/**
 * Procedural toon-shaded Three.js fallback meshes for 1-1..1-5 critter-inspired cosmetics
 * that are not yet baked into `assets/3d/cosmetics-*.glb`.
 *
 * Every mesh uses the exact same Three.js socket coordinate convention as the Blender 5.3
 * cosmetic packs (`+X` right, `+Y` up, `+Z` front toward camera) and semantic material role
 * names (`Mat_Primary`, `Mat_PrimaryDark`, `Mat_Secondary`, `Mat_Accent`, `Mat_Ink`,
 * `Mat_Glass`, `Mat_Sky`, `Mat_Highlight`) so `Cosmetic3DManager.mountItem()` automatically
 * applies the Mashimaro 2D-cel shader, crack-free inverted-hull ink outlines, per-species
 * anti-clipping fits, `FrontMount` reparenting, and live Style Store swatch colors.
 */
import * as THREE from 'three';

export const PROCEDURAL_COSMETIC_3D_IDS = [
  'bunny_ears_headband',
  'clover_leaf_collar',
  'prickle_quill_scarf',
  'lily_pad_cloak',
  'pond_frog_pack',
  'sunbeam_shades',
  'gecko_goggles',
  'acorn_forager_vest',
] as const;

export type ProceduralCosmetic3DId = (typeof PROCEDURAL_COSMETIC_3D_IDS)[number];

const PROCEDURAL_TEMPLATE_CACHE = new Map<string, THREE.Group>();

// Exact measured Mashimaro pear torso cross-sections from all 14 character GLBs
// Format: [worldY, rx, zFront, zBack]
const TORSO_SLICES: readonly (readonly [number, number, number, number])[] = [
  [0.16, 0.335, 0.354, -0.304],
  [0.22, 0.372, 0.388, -0.334],
  [0.28, 0.394, 0.408, -0.351],
  [0.36, 0.400, 0.414, -0.356],
  [0.46, 0.390, 0.400, -0.349],
  [0.56, 0.362, 0.365, -0.338],
  [0.64, 0.332, 0.328, -0.316],
  [0.70, 0.312, 0.296, -0.292],
  [0.75, 0.298, 0.272, -0.276],
];

const SPINE_WORLD_Y = 0.45;
const NECK_WORLD_Y = 0.715;
const NECK_MOUNT_Z = 0.02;
const EYE_X = 0.222;

function sampleTorsoProfile(worldY: number): [number, number, number] {
  if (worldY <= TORSO_SLICES[0][0]) {
    const [, rx, zf, zb] = TORSO_SLICES[0];
    return [rx, zf, zb];
  }
  const last = TORSO_SLICES[TORSO_SLICES.length - 1];
  if (worldY >= last[0]) {
    return [last[1], last[2], last[3]];
  }
  for (let i = 0; i < TORSO_SLICES.length - 1; i++) {
    const [y0, rx0, zf0, zb0] = TORSO_SLICES[i];
    const [y1, rx1, zf1, zb1] = TORSO_SLICES[i + 1];
    if (worldY >= y0 && worldY <= y1) {
      const t = (worldY - y0) / Math.max(1e-6, y1 - y0);
      return [rx0 + (rx1 - rx0) * t, zf0 + (zf1 - zf0) * t, zb0 + (zb1 - zb0) * t];
    }
  }
  return [last[1], last[2], last[3]];
}

/** Smooth wrap-around face curvature in eyewear-local Three.js space (+Z = forward). */
function faceArcZ(x: number, zExtra = 0): number {
  return 0.038 - 0.58 * x * x + zExtra;
}

/** Front chest +Z coordinate in neck-local Three.js space `(0, 0.715, 0.02)`. */
function neckChestZ(x: number, yLocal: number, clearance = 0.048): number {
  const [rx, zf] = sampleTorsoProfile(NECK_WORLD_Y + yLocal);
  const rxP = rx + clearance;
  const zfP = zf + clearance;
  const u = Math.max(-0.96, Math.min(0.96, x / Math.max(0.05, rxP)));
  return zfP * Math.sqrt(Math.max(0.04, 1 - u * u)) - NECK_MOUNT_Z;
}

/** Front chest +Z coordinate in spine-local Three.js space `(0, 0.45, 0)`. */
function spineFrontZ(x: number, yLocal: number, clearance = 0.036): number {
  const [rx, zf] = sampleTorsoProfile(SPINE_WORLD_Y + yLocal);
  const rxC = rx + clearance;
  const zfC = zf + clearance;
  const u = Math.max(-0.96, Math.min(0.96, x / Math.max(0.05, rxC)));
  return zfC * Math.sqrt(Math.max(0.04, 1 - u * u));
}

/**
 * Bake averaged smooth vertex normals into `aSmoothNormal` + `aOutlineWeight`
 * so Three.js inverted-hull ink outlines remain 100% crack-free on hard-edged primitives.
 */
function bakeProceduralSmoothNormals(geometry: THREE.BufferGeometry, outlineWeight = 1.0): void {
  if (!geometry.attributes.normal) {
    geometry.computeVertexNormals();
  }
  const posAttr = geometry.attributes.position;
  const normAttr = geometry.attributes.normal;
  const count = posAttr.count;
  const smoothArr = new Float32Array(count * 3);
  const weightArr = new Float32Array(count);

  const buckets = new Map<string, [number, number, number]>();
  for (let i = 0; i < count; i++) {
    const key = `${Math.round(posAttr.getX(i) * 2000)},${Math.round(posAttr.getY(i) * 2000)},${Math.round(posAttr.getZ(i) * 2000)}`;
    const nx = normAttr ? normAttr.getX(i) : 0;
    const ny = normAttr ? normAttr.getY(i) : 1;
    const nz = normAttr ? normAttr.getZ(i) : 0;
    const acc = buckets.get(key);
    if (acc) {
      acc[0] += nx;
      acc[1] += ny;
      acc[2] += nz;
    } else {
      buckets.set(key, [nx, ny, nz]);
    }
  }

  for (let i = 0; i < count; i++) {
    const key = `${Math.round(posAttr.getX(i) * 2000)},${Math.round(posAttr.getY(i) * 2000)},${Math.round(posAttr.getZ(i) * 2000)}`;
    const acc = buckets.get(key);
    const nx = acc ? acc[0] : 0;
    const ny = acc ? acc[1] : 1;
    const nz = acc ? acc[2] : 0;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-4) {
      smoothArr[i * 3] = nx / len;
      smoothArr[i * 3 + 1] = ny / len;
      smoothArr[i * 3 + 2] = nz / len;
    } else {
      smoothArr[i * 3] = 0;
      smoothArr[i * 3 + 1] = 1;
      smoothArr[i * 3 + 2] = 0;
    }
    weightArr[i] = outlineWeight;
  }

  geometry.setAttribute('aSmoothNormal', new THREE.BufferAttribute(smoothArr, 3));
  geometry.setAttribute('aOutlineWeight', new THREE.BufferAttribute(weightArr, 1));
}

const ROLE_PLACEHOLDER_MATS = new Map<string, THREE.MeshBasicMaterial>();

function roleMaterial(roleName: string): THREE.MeshBasicMaterial {
  let mat = ROLE_PLACEHOLDER_MATS.get(roleName);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial();
    mat.name = roleName;
    ROLE_PLACEHOLDER_MATS.set(roleName, mat);
  }
  return mat;
}

interface AddPartOptions {
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
  outlineWeight?: number;
}

function addMesh(
  parent: THREE.Object3D,
  name: string,
  geometry: THREE.BufferGeometry,
  roleName: string,
  opts: AddPartOptions = {}
): THREE.Mesh {
  bakeProceduralSmoothNormals(geometry, opts.outlineWeight ?? 1.0);
  const mesh = new THREE.Mesh(geometry, roleMaterial(roleName));
  mesh.name = name;
  if (opts.pos) mesh.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
  if (opts.rot) mesh.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
  if (opts.scale) mesh.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
  parent.add(mesh);
  return mesh;
}

function makeCurveTube(
  parent: THREE.Object3D,
  name: string,
  points: readonly [number, number, number][],
  radius: number,
  roleName: string,
  closed = false,
  tubularSegments = 24,
  radialSegments = 10,
  outlineWeight = 1.0
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    closed
  );
  const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed);
  return addMesh(parent, name, geo, roleName, { outlineWeight });
}

function makeNeckCollarRing(
  parent: THREE.Object3D,
  name: string,
  roleName: string,
  yFront = -0.02,
  yBack = 0.014,
  tubeR = 0.032,
  clearance = 0.038,
  segs = 32
): THREE.Mesh {
  const [rx, zf, zb] = sampleTorsoProfile(NECK_WORLD_Y);
  const rxC = rx + clearance;
  const zfC = zf + clearance - NECK_MOUNT_Z;
  const zbC = zb - clearance - NECK_MOUNT_Z;
  const zCenter = 0.5 * (zfC + zbC);
  const rzC = 0.5 * (zfC - zbC);

  const pts: [number, number, number][] = [];
  for (let i = 0; i < segs; i++) {
    const ang = (Math.PI * 2 * i) / segs;
    const x = Math.cos(ang) * rxC;
    const z = zCenter + Math.sin(ang) * rzC;
    // Dip gently under chin at front (+Z where sin(ang) = +1)
    const frontFac = 0.5 * (1 + Math.sin(ang));
    const y = yBack + (yFront - yBack) * frontFac;
    pts.push([x, y, z]);
  }
  return makeCurveTube(parent, name, pts, tubeR, roleName, true, segs, 10);
}

/** Build a solid double-walled quad-grid shell from front & back point grids. */
function makeShellGeometry(
  frontGrid: readonly (readonly [number, number, number])[][],
  backGrid: readonly (readonly [number, number, number])[][]
): THREE.BufferGeometry {
  const rows = frontGrid.length - 1;
  const cols = frontGrid[0].length - 1;
  const positions: number[] = [];

  const pushQuad = (
    a: readonly [number, number, number],
    b: readonly [number, number, number],
    c: readonly [number, number, number],
    d: readonly [number, number, number]
  ) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    positions.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
  };

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      // Front faces
      pushQuad(frontGrid[j][i], frontGrid[j + 1][i], frontGrid[j + 1][i + 1], frontGrid[j][i + 1]);
      // Back faces (reversed winding)
      pushQuad(backGrid[j][i + 1], backGrid[j + 1][i + 1], backGrid[j + 1][i], backGrid[j][i]);
    }
  }
  // Top & bottom rims
  for (let i = 0; i < cols; i++) {
    pushQuad(frontGrid[0][i], frontGrid[0][i + 1], backGrid[0][i + 1], backGrid[0][i]);
    pushQuad(frontGrid[rows][i + 1], frontGrid[rows][i], backGrid[rows][i], backGrid[rows][i + 1]);
  }
  // Left & right rims
  for (let j = 0; j < rows; j++) {
    pushQuad(frontGrid[j + 1][0], frontGrid[j][0], backGrid[j][0], backGrid[j + 1][0]);
    pushQuad(frontGrid[j][cols], frontGrid[j + 1][cols], backGrid[j + 1][cols], backGrid[j][cols]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Deform an extruded 2D eyewear shape centered at `cx` along the Mashimaro face arc. */
function curveEyewearGeometry(
  geo: THREE.BufferGeometry,
  cx: number,
  zExtra = 0
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const worldX = x + cx;
    const zDelta = faceArcZ(worldX, zExtra) - faceArcZ(cx, zExtra);
    pos.setZ(i, z + zDelta);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function addEyewearTempleArms(
  parent: THREE.Object3D,
  prefix: string,
  roleName: string,
  yAttach = 0.022,
  radius = 0.015,
  xStart = 0.39
): void {
  for (const [sign, tag] of [
    [-1, 'L'],
    [1, 'R'],
  ] as const) {
    const z0 = faceArcZ(xStart);
    const pts: [number, number, number][] = [
      [sign * xStart, yAttach, z0],
      [sign * (xStart + 0.075), yAttach + 0.004, z0 - 0.055],
      [sign * 0.515, yAttach - 0.004, z0 - 0.165],
      [sign * 0.505, yAttach - 0.025, z0 - 0.285],
      [sign * 0.485, yAttach - 0.068, z0 - 0.345],
    ];
    makeCurveTube(parent, `${prefix}_Arm_${tag}`, pts, radius, roleName, false, 14, 8);
  }
}

/* ========================================================================= */
/* 1. FLOPPY BUNNY EARS (`bunny_ears_headband`, hat slot)                    */
/* ========================================================================= */
function buildBunnyEarsHeadband(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'Item_bunny_ears_headband';

  // Cozy arched daisy headband hugging the skull top
  const bandPts: [number, number, number][] = [];
  for (let i = 0; i <= 16; i++) {
    const u = (i / 16) * 2 - 1;
    const x = u * 0.245;
    const y = 0.022 - 0.34 * x * x;
    const z = 0.026 - 0.14 * x * x;
    bandPts.push([x, y, z]);
  }
  makeCurveTube(root, 'BE_Headband', bandPts, 0.022, 'Mat_Accent', false, 20, 10);

  // Cute daisy center button on front of headband
  addMesh(root, 'BE_Daisy', new THREE.SphereGeometry(0.036, 14, 10), 'Mat_Accent', {
    pos: [0, 0.032, 0.056],
    scale: [1.0, 0.9, 0.6],
  });
  addMesh(root, 'BE_DaisyDot', new THREE.SphereGeometry(0.017, 10, 8), 'Mat_Highlight', {
    pos: [0, 0.033, 0.074],
    scale: [1.0, 1.0, 0.55],
    outlineWeight: 0,
  });

  // Left perked upright plush bunny ear
  const leftEar = new THREE.Group();
  leftEar.name = 'BE_Ear_L';
  leftEar.position.set(-0.115, 0.02, 0.01);
  leftEar.rotation.set(-0.08, 0.06, 0.16);
  addMesh(leftEar, 'BE_EarOuter_L', new THREE.SphereGeometry(1.0, 18, 14), 'Mat_Primary', {
    pos: [0, 0.145, 0],
    scale: [0.064, 0.165, 0.044],
  });
  addMesh(leftEar, 'BE_EarInner_L', new THREE.SphereGeometry(1.0, 14, 10), 'Mat_Secondary', {
    pos: [0, 0.14, 0.030],
    scale: [0.036, 0.115, 0.020],
    outlineWeight: 0,
  });
  root.add(leftEar);

  // Right sleepy "dozy lop" folded bunny ear (rises from crown, then flops softly sideways!)
  const rightBase = new THREE.Group();
  rightBase.name = 'BE_Ear_R';
  rightBase.position.set(0.105, 0.02, 0.01);
  addMesh(rightBase, 'BE_EarStem_R', new THREE.SphereGeometry(1.0, 16, 12), 'Mat_Primary', {
    pos: [0.035, 0.085, 0],
    rot: [-0.06, 0, -0.45],
    scale: [0.058, 0.098, 0.044],
  });
  addMesh(rightBase, 'BE_EarFlop_R', new THREE.SphereGeometry(1.0, 18, 14), 'Mat_Primary', {
    pos: [0.145, 0.095, 0.028],
    rot: [0.16, -0.14, -1.28],
    scale: [0.058, 0.132, 0.042],
  });
  addMesh(rightBase, 'BE_EarInner_R', new THREE.SphereGeometry(1.0, 12, 10), 'Mat_Secondary', {
    pos: [0.138, 0.072, 0.054],
    rot: [0.22, -0.14, -1.28],
    scale: [0.032, 0.082, 0.018],
    outlineWeight: 0,
  });
  root.add(rightBase);

  return root;
}

/* ========================================================================= */
/* 2. RED CLOVER BOW (`clover_leaf_collar`, neck slot)                       */
/* ========================================================================= */
function buildCloverLeafCollar(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'Item_clover_leaf_collar';

  // Fitted 360° meadow sage ribbon collar
  makeNeckCollarRing(root, 'CL_Collar', 'Mat_Secondary', -0.018, 0.015, 0.028, 0.038, 32);

  // Flanking meadow leaf sprigs under chin
  const zSprig = neckChestZ(0.11, -0.048, 0.054);
  for (const [sign, tag] of [
    [-1, 'L'],
    [1, 'R'],
  ] as const) {
    addMesh(root, `CL_Leaf_${tag}`, new THREE.SphereGeometry(1.0, 14, 10), 'Mat_Secondary', {
      pos: [sign * 0.115, -0.052, zSprig],
      rot: [0.26, sign * 0.34, sign * 0.42],
      scale: [0.068, 0.034, 0.020],
    });
  }

  // Four plump Red Clover blossom petals centered under chin
  const zPetal = neckChestZ(0, -0.046, 0.064);
  const petals: readonly [string, number, number, number, number, number][] = [
    ['TL', -0.052, -0.018, 0.056, 0.044, 0.40],
    ['TR', 0.052, -0.018, 0.056, 0.044, -0.40],
    ['BL', -0.042, -0.080, 0.050, 0.040, -0.46],
    ['BR', 0.042, -0.080, 0.050, 0.040, 0.46],
  ];
  for (const [tag, px, py, sx, sy, rz] of petals) {
    addMesh(root, `CL_Petal_${tag}`, new THREE.SphereGeometry(1.0, 14, 10), 'Mat_Primary', {
      pos: [px, py, zPetal + (py < -0.05 ? 0.012 : 0)],
      rot: [0.34, px * 1.4, rz],
      scale: [sx, sy, 0.024],
    });
  }

  // Gleaming golden honey-pollen center knot
  addMesh(root, 'CL_Center', new THREE.SphereGeometry(0.034, 14, 10), 'Mat_Accent', {
    pos: [0, -0.048, zPetal + 0.026],
    scale: [1.0, 1.0, 0.72],
  });

  return root;
}

/* ========================================================================= */
/* 3. PRICKLE KNIT SCARF (`prickle_quill_scarf`, neck slot)                  */
/* ========================================================================= */
function buildPrickleQuillScarf(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'Item_prickle_quill_scarf';

  // Cozy chunky chestnut knit collar ring
  makeNeckCollarRing(root, 'PQ_Collar', 'Mat_Primary', -0.022, 0.018, 0.044, 0.044, 32);

  // Scalloped hedgehog-quill tufts around the front/sides + speckled cream stitch marks
  const [rx, zf] = sampleTorsoProfile(NECK_WORLD_Y - 0.03);
  const rxC = rx + 0.068;
  const zfC = zf + 0.068 - NECK_MOUNT_Z;
  const tuftAngles = [-1.15, -0.76, -0.38, 0, 0.38, 0.76, 1.15];
  tuftAngles.forEach((a, idx) => {
    const x = Math.sin(a) * rxC;
    const z = Math.cos(a) * zfC;
    const y = -0.068 - 0.016 * Math.cos(a);
    addMesh(root, `PQ_Quill_${idx}`, new THREE.ConeGeometry(0.044, 0.095, 10), 'Mat_Primary', {
      pos: [x, y, z],
      rot: [Math.PI - 0.34 * Math.cos(a), 0, -a * 0.42],
    });
    // Cream quill stitch stripe on front face of each tuft
    addMesh(root, `PQ_Stitch_${idx}`, new THREE.CylinderGeometry(0.008, 0.008, 0.048, 8), 'Mat_Secondary', {
      pos: [x * 1.04, y + 0.006, z * 1.05 + 0.012],
      rot: [0.32 * Math.cos(a), 0, -a * 0.42],
      outlineWeight: 0,
    });
  });

  // Tucked hanging knit scarf tail on viewer's right front chest
  const tailPts: [number, number, number][] = [
    [0.165, -0.038, neckChestZ(0.165, -0.038, 0.064)],
    [0.190, -0.105, neckChestZ(0.190, -0.105, 0.068)],
    [0.175, -0.185, neckChestZ(0.175, -0.185, 0.068)],
  ];
  makeCurveTube(root, 'PQ_Tail', tailPts, 0.042, 'Mat_PrimaryDark', false, 12, 10);

  // Cream horizontal knit bar across scarf tail + crimson yarn pin
  const yStripe = -0.135;
  addMesh(root, 'PQ_TailStripe', new THREE.BoxGeometry(0.072, 0.018, 0.052), 'Mat_Secondary', {
    pos: [0.185, yStripe, neckChestZ(0.185, yStripe, 0.072)],
    rot: [0.18, 0.36, -0.10],
    outlineWeight: 0,
  });
  addMesh(root, 'PQ_Pin', new THREE.SphereGeometry(0.028, 12, 10), 'Mat_Accent', {
    pos: [0.165, -0.052, neckChestZ(0.165, -0.052, 0.095)],
  });

  return root;
}

/* ========================================================================= */
/* 4. LILY PAD CLOAK (`lily_pad_cloak`, cape slot)                           */
/* ========================================================================= */
function buildLilyPadCloak(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'Item_lily_pad_cloak';

  // Broad rounded water-lily leaf mantle billowing smoothly behind the character (-Z = back)
  // Includes signature lily-pad V-notch along the lower-right rim!
  const nu = 18;
  const nv = 12;
  const fg: [number, number, number][][] = [];
  const bg: [number, number, number][][] = [];
  const th = 0.024;

  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    const yBase = 0.088 - v * 0.50;
    // Rounded circular lily-pad breadth peaking around mid-lower cloak
    const padSpan = 0.29 + 0.32 * Math.sin(Math.min(1, v * 0.92 + 0.14) * Math.PI * 0.72);
    const zBillow = -0.025 - 0.285 * Math.pow(v, 1.1);
    const rf: [number, number, number][] = [];
    const rb: [number, number, number][] = [];
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1;
      // Signature lily-pad V-notch carved on lower-right edge (`u > 0.65, v ∈ [0.52, 0.84]`)
      let notch = 0;
      if (u > 0.55 && v > 0.45 && v < 0.88) {
        const dv = 1 - Math.abs(v - 0.68) / 0.22;
        const du = Math.max(0, (u - 0.55) / 0.45);
        notch = Math.max(0, dv) * du * 0.14;
      }
      const x = u * (padSpan - notch);
      const ripple = -0.022 * Math.cos(u * Math.PI * 2.0) * v;
      const shoulderWrap = 0.105 * u * u * (1 - 0.65 * v);
      const z = zBillow + ripple + shoulderWrap;
      const y = yBase + 0.032 * (1 - u * u) * v;
      rf.push([x, y, z + th * 0.5]);
      rb.push([x, y, z - th * 0.5]);
    }
    fg.push(rf);
    bg.push(rb);
  }
  addMesh(root, 'LP_Mantle', makeShellGeometry(fg, bg), 'Mat_Primary');

  // Radiating botanical leaf ribs on the back face of the lily pad
  const veinRoutes: readonly [number, number, number][][] = [
    [
      [-0.08, 0.01, -0.085],
      [-0.26, -0.10, -0.165],
      [-0.44, -0.22, -0.235],
    ],
    [
      [-0.06, -0.05, -0.120],
      [-0.20, -0.21, -0.225],
      [-0.32, -0.34, -0.295],
    ],
    [
      [0.08, 0.01, -0.085],
      [0.26, -0.10, -0.165],
      [0.42, -0.21, -0.230],
    ],
    [
      [0.06, -0.05, -0.120],
      [0.19, -0.21, -0.225],
      [0.30, -0.34, -0.295],
    ],
  ];
  veinRoutes.forEach((pts, idx) => {
    makeCurveTube(root, `LP_Vein_${idx}`, pts, 0.011, 'Mat_Secondary', false, 10, 6, 0);
  });

  // Morning dewdrop glistening on left leaf wing
  addMesh(root, 'LP_Dewdrop', new THREE.SphereGeometry(0.034, 14, 10), 'Mat_Sky', {
    pos: [-0.39, -0.20, -0.235],
    scale: [1.0, 1.0, 0.72],
    outlineWeight: 0,
  });

  // Front neck cord & blooming pink water-lily clasp (reparented onto front neck socket!)
  const front = new THREE.Group();
  front.name = 'FrontMount';
  const cordPts: [number, number, number][] = [-0.24, -0.13, 0, 0.13, 0.24].map((x) => [
    x,
    -0.016 - 0.014 * (1 - Math.pow(x / 0.25, 2)),
    neckChestZ(x, -0.016, 0.044),
  ]);
  makeCurveTube(front, 'LP_FrontCord', cordPts, 0.014, 'Mat_Primary', false, 14, 8);
  const zClasp = neckChestZ(0, -0.032, 0.062);
  addMesh(front, 'LP_LilyL', new THREE.SphereGeometry(1.0, 12, 10), 'Mat_Accent', {
    pos: [-0.034, -0.034, zClasp],
    rot: [0.25, -0.2, 0.55],
    scale: [0.038, 0.024, 0.018],
  });
  addMesh(front, 'LP_LilyR', new THREE.SphereGeometry(1.0, 12, 10), 'Mat_Accent', {
    pos: [0.034, -0.034, zClasp],
    rot: [0.25, 0.2, -0.55],
    scale: [0.038, 0.024, 0.018],
  });
  addMesh(front, 'LP_LilyCenter', new THREE.SphereGeometry(1.0, 12, 10), 'Mat_Accent', {
    pos: [0, -0.026, zClasp + 0.014],
    rot: [0.22, 0, 0],
    scale: [0.026, 0.038, 0.020],
  });
  root.add(front);

  return root;
}

/* ========================================================================= */
/* 5. CLOVER FROG PACK (`pond_frog_pack`, cape slot)                         */
/* ========================================================================= */
function buildPondFrogPack(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'Item_pond_frog_pack';

  // Plump rounded froggy satchel body resting cleanly on upper back (-Z = back)
  addMesh(root, 'FP_Body', new THREE.SphereGeometry(1.0, 22, 16), 'Mat_Primary', {
    pos: [0, -0.055, -0.145],
    scale: [0.33, 0.23, 0.145],
  });

  // Cream frog belly pocket panel on back of satchel
  addMesh(root, 'FP_Pocket', new THREE.SphereGeometry(1.0, 18, 12), 'Mat_Secondary', {
    pos: [0, -0.115, -0.225],
    scale: [0.22, 0.12, 0.075],
    outlineWeight: 0,
  });

  // Cute frog smile curve on back face
  makeCurveTube(
    root,
    'FP_Smile',
    [
      [-0.10, -0.025, -0.282],
      [0, -0.058, -0.296],
      [0.10, -0.025, -0.282],
    ],
    0.010,
    'Mat_Ink',
    false,
    12,
    6,
    0
  );

  // Two adorable bulging frog eyes peeking over BOTH shoulders (visible from front AND back!)
  for (const [sign, tag] of [
    [-1, 'L'],
    [1, 'R'],
  ] as const) {
    const ex = sign * 0.235;
    const ey = 0.165;
    const ez = -0.115;
    addMesh(root, `FP_EyeDome_${tag}`, new THREE.SphereGeometry(0.105, 16, 12), 'Mat_Primary', {
      pos: [ex, ey, ez],
    });
    // Back-facing glossy frog eye
    addMesh(root, `FP_ScleraB_${tag}`, new THREE.SphereGeometry(0.064, 14, 10), 'Mat_Secondary', {
      pos: [ex, ey + 0.008, ez - 0.066],
      scale: [1.0, 1.0, 0.65],
      outlineWeight: 0,
    });
    addMesh(root, `FP_PupilB_${tag}`, new THREE.SphereGeometry(0.032, 10, 8), 'Mat_Ink', {
      pos: [ex, ey + 0.008, ez - 0.100],
      scale: [1.0, 1.0, 0.55],
      outlineWeight: 0,
    });
    addMesh(root, `FP_GlintB_${tag}`, new THREE.SphereGeometry(0.014, 8, 6), 'Mat_Highlight', {
      pos: [ex - sign * 0.014, ey + 0.024, ez - 0.112],
      outlineWeight: 0,
    });
    // Front-peeking glossy frog eye so it smiles forward over the shoulders!
    addMesh(root, `FP_ScleraF_${tag}`, new THREE.SphereGeometry(0.060, 14, 10), 'Mat_Secondary', {
      pos: [ex, ey + 0.008, ez + 0.064],
      scale: [1.0, 1.0, 0.65],
      outlineWeight: 0,
    });
    addMesh(root, `FP_PupilF_${tag}`, new THREE.SphereGeometry(0.030, 10, 8), 'Mat_Ink', {
      pos: [ex, ey + 0.008, ez + 0.096],
      scale: [1.0, 1.0, 0.55],
      outlineWeight: 0,
    });
    // Rosy cheek blush dots on outer flanks
    addMesh(root, `FP_Blush_${tag}`, new THREE.SphereGeometry(0.044, 12, 8), 'Mat_Accent', {
      pos: [sign * 0.295, -0.075, -0.155],
      scale: [0.75, 0.72, 1.0],
      outlineWeight: 0,
    });
  }

  // Front canvas backpack shoulder straps + cream buckles (`FrontMount`)
  const front = new THREE.Group();
  front.name = 'FrontMount';
  for (const [sign, tag] of [
    [-1, 'L'],
    [1, 'R'],
  ] as const) {
    const strapPts: [number, number, number][] = [
      [sign * 0.215, 0.015, neckChestZ(sign * 0.215, 0.015, 0.046)],
      [sign * 0.185, -0.075, neckChestZ(sign * 0.185, -0.075, 0.052)],
      [sign * 0.175, -0.175, neckChestZ(sign * 0.175, -0.175, 0.054)],
    ];
    makeCurveTube(front, `FP_Strap_${tag}`, strapPts, 0.022, 'Mat_Primary', false, 12, 8);
    addMesh(front, `FP_Buckle_${tag}`, new THREE.BoxGeometry(0.046, 0.036, 0.028), 'Mat_Secondary', {
      pos: [sign * 0.184, -0.088, neckChestZ(sign * 0.184, -0.088, 0.068)],
      rot: [0.18, sign * 0.32, 0],
    });
  }
  root.add(front);

  return root;
}

/* ========================================================================= */
/* 6. SUNBEAM SHADES (`sunbeam_shades`, eyewear slot)                        */
/* ========================================================================= */
function buildSunbeamShades(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'Item_sunbeam_shades';

  addEyewearTempleArms(root, 'SUN', 'Mat_Primary', 0.038, 0.016, 0.382);

  // Curved golden bridge
  makeCurveTube(
    root,
    'SUN_Bridge',
    [
      [-0.082, 0.034, faceArcZ(0.082)],
      [0, 0.050, faceArcZ(0, 0.008)],
      [0.082, 0.034, faceArcZ(0.082)],
    ],
    0.017,
    'Mat_Primary',
    false,
    10,
    8
  );

  for (const [sign, tag] of [
    [-1, 'L'],
    [1, 'R'],
  ] as const) {
    const cx = sign * EYE_X;
    // Flared cat-eye / sun-wing silhouette flaring up at the outer brow!
    const buildWingShape = (sx: number, sy: number): THREE.Shape => {
      const s = new THREE.Shape();
      const innerX = -sign * 0.145 * sx;
      const outerX = sign * 0.195 * sx;
      const topInnerY = 0.058 * sy;
      const topOuterY = 0.098 * sy;
      const botY = -0.084 * sy;
      s.moveTo(innerX, topInnerY);
      s.quadraticCurveTo(0, 0.072 * sy, outerX, topOuterY);
      s.quadraticCurveTo(sign * 0.165 * sx, -0.045 * sy, 0, botY);
      s.quadraticCurveTo(-sign * 0.135 * sx, -0.062 * sy, innerX, topInnerY);
      return s;
    };

    const frameGeo = new THREE.ExtrudeGeometry(buildWingShape(1.0, 1.0), {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 2,
      curveSegments: 10,
    });
    frameGeo.translate(0, 0, -0.013);
    curveEyewearGeometry(frameGeo, cx, 0);
    addMesh(root, `SUN_Frame_${tag}`, frameGeo, 'Mat_Primary', {
      pos: [cx, 0.012, faceArcZ(cx)],
    });

    const lensGeo = new THREE.ExtrudeGeometry(buildWingShape(0.83, 0.80), {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 1,
      curveSegments: 10,
    });
    lensGeo.translate(0, 0, -0.016);
    curveEyewearGeometry(lensGeo, cx, 0.003);
    addMesh(root, `SUN_Lens_${tag}`, lensGeo, 'Mat_Secondary', {
      pos: [cx, 0.012, faceArcZ(cx, 0.003)],
      outlineWeight: 0,
    });

    // Flaring sunburst brow-ray crest off outer corner
    const rx0 = cx + sign * 0.165;
    const rx1 = cx + sign * 0.245;
    makeCurveTube(
      root,
      `SUN_Ray_${tag}`,
      [
        [rx0, 0.095, faceArcZ(rx0)],
        [rx1, 0.148, faceArcZ(rx1)],
      ],
      0.015,
      'Mat_Primary',
      false,
      6,
      8
    );

    // Crisp cream glint stud on outer upper frame
    const gx = cx + sign * 0.125;
    addMesh(root, `SUN_Glint_${tag}`, new THREE.SphereGeometry(0.014, 8, 6), 'Mat_Accent', {
      pos: [gx, 0.068, faceArcZ(gx, 0.020)],
      outlineWeight: 0,
    });
  }

  return root;
}

/* ========================================================================= */
/* 7. GECKO GOGGLES (`gecko_goggles`, eyewear slot)                          */
/* ========================================================================= */
function buildGeckoGoggles(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'Item_gecko_goggles';

  // Chunky leather side straps + riveted bridge strap
  addEyewearTempleArms(root, 'GG', 'Mat_Accent', 0.008, 0.024, 0.375);
  makeCurveTube(
    root,
    'GG_Bridge',
    [
      [-0.088, 0.008, faceArcZ(0.088, 0.004)],
      [0, 0.012, faceArcZ(0, 0.010)],
      [0.088, 0.008, faceArcZ(0.088, 0.004)],
    ],
    0.024,
    'Mat_Accent',
    false,
    10,
    8
  );

  for (const [sign, tag] of [
    [-1, 'L'],
    [1, 'R'],
  ] as const) {
    const cx = sign * EYE_X;
    const cz = faceArcZ(cx, 0.004);
    const yaw = -sign * 0.24;

    // Big round sunlit brass goggle housing rim
    addMesh(root, `GG_Rim_${tag}`, new THREE.TorusGeometry(0.132, 0.028, 12, 24), 'Mat_Primary', {
      pos: [cx, 0.008, cz],
      rot: [0, yaw, 0],
    });
    // Translucent meadow-tinted glass lens (uses Mat_Glass -> palette.secondary at alpha 0.44)
    addMesh(root, `GG_Lens_${tag}`, new THREE.CylinderGeometry(0.118, 0.118, 0.014, 20), 'Mat_Glass', {
      pos: [cx, 0.008, cz + 0.004],
      rot: [Math.PI / 2, 0, -yaw],
      outlineWeight: 0,
    });
    // Outer brass rivet stud
    const rx = cx + sign * 0.148;
    addMesh(root, `GG_Rivet_${tag}`, new THREE.SphereGeometry(0.016, 10, 8), 'Mat_Highlight', {
      pos: [rx, 0.008, faceArcZ(rx, 0.016)],
      outlineWeight: 0,
    });
  }

  return root;
}

/* ========================================================================= */
/* 8. ACORN FORAGER TUNIC (`acorn_forager_vest`, outfit slot)                */
/* ========================================================================= */
function buildAcornForagerVest(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'Item_acorn_forager_vest';

  // Double-walled pear-torso sleeveless woodland tunic with lower-back tail arch cutout
  const segs = 32;
  const rings = 12;
  const yBot = -0.235;
  const yTop = 0.245;
  const clearance = 0.028;
  const thickness = 0.018;

  const outGrid: [number, number, number][][] = [];
  const inGrid: [number, number, number][][] = [];
  for (let j = 0; j <= rings; j++) {
    const v = j / rings;
    const rOut: [number, number, number][] = [];
    const rIn: [number, number, number][] = [];
    for (let i = 0; i <= segs; i++) {
      const ang = (Math.PI * 2 * i) / segs;
      // Lower-back tail arch lift around -Z (sin(ang) ≈ -1)
      const backFac = Math.max(0, -Math.sin(ang));
      const tailLift = Math.pow(backFac, 3.0) * 0.145;
      const yB = yBot + tailLift;
      const y = yB + (yTop - yB) * v;
      const [rx, zf, zb] = sampleTorsoProfile(SPINE_WORLD_Y + y);

      const rxOut = rx + clearance + thickness;
      const zfOut = zf + clearance + thickness;
      const zbOut = zb - clearance - thickness;
      const zcOut = 0.5 * (zfOut + zbOut);
      const rzOut = 0.5 * (zfOut - zbOut);

      const rxIn = rx + clearance;
      const zfIn = zf + clearance;
      const zbIn = zb - clearance;
      const zcIn = 0.5 * (zfIn + zbIn);
      const rzIn = 0.5 * (zfIn - zbIn);

      rOut.push([Math.cos(ang) * rxOut, y, zcOut + Math.sin(ang) * rzOut]);
      rIn.push([Math.cos(ang) * rxIn, y, zcIn + Math.sin(ang) * rzIn]);
    }
    outGrid.push(rOut);
    inGrid.push(rIn);
  }
  addMesh(root, 'AF_Tunic', makeShellGeometry(outGrid, inGrid), 'Mat_Primary');

  // Cream sherpa trim band around lower hem (following tail arch!)
  const hemPts: [number, number, number][] = [];
  for (let i = 0; i < 32; i++) {
    const ang = (Math.PI * 2 * i) / 32;
    const backFac = Math.max(0, -Math.sin(ang));
    const y = yBot + Math.pow(backFac, 3.0) * 0.145 + 0.015;
    const [rx, zf, zb] = sampleTorsoProfile(SPINE_WORLD_Y + y);
    const rxC = rx + clearance + 0.022;
    const zfC = zf + clearance + 0.022;
    const zbC = zb - clearance - 0.022;
    const zc = 0.5 * (zfC + zbC);
    const rz = 0.5 * (zfC - zbC);
    hemPts.push([Math.cos(ang) * rxC, y, zc + Math.sin(ang) * rz]);
  }
  makeCurveTube(root, 'AF_HemTrim', hemPts, 0.022, 'Mat_Secondary', true, 32, 8);

  // Fluffy cream sherpa collar around top neck opening
  const collarPts: [number, number, number][] = [];
  for (let i = 0; i < 28; i++) {
    const ang = (Math.PI * 2 * i) / 28;
    const [rx, zf, zb] = sampleTorsoProfile(SPINE_WORLD_Y + yTop);
    const rxC = rx + clearance + 0.016;
    const zfC = zf + clearance + 0.016;
    const zbC = zb - clearance - 0.016;
    const zc = 0.5 * (zfC + zbC);
    const rz = 0.5 * (zfC - zbC);
    const dip = Math.max(0, Math.sin(ang)) * -0.022;
    collarPts.push([Math.cos(ang) * rxC, yTop + dip, zc + Math.sin(ang) * rz]);
  }
  makeCurveTube(root, 'AF_Collar', collarPts, 0.032, 'Mat_Secondary', true, 28, 10);

  // Woodland green toggle clasp at center front collar
  addMesh(root, 'AF_Clasp', new THREE.SphereGeometry(0.028, 12, 10), 'Mat_Accent', {
    pos: [0, yTop - 0.024, spineFrontZ(0, yTop - 0.024, 0.068)],
  });

  // Diagonal woodland forager sash sweeping across front chest
  const sashPts: [number, number, number][] = [
    [-0.22, 0.19, spineFrontZ(-0.22, 0.19, 0.056)],
    [-0.08, 0.08, spineFrontZ(-0.08, 0.08, 0.056)],
    [0.08, -0.04, spineFrontZ(0.08, -0.04, 0.056)],
    [0.24, -0.15, spineFrontZ(0.24, -0.15, 0.056)],
  ];
  makeCurveTube(root, 'AF_Sash', sashPts, 0.022, 'Mat_PrimaryDark', false, 14, 8);

  // Stitched 3D acorn snack pouch right on front belly
  const yPouch = -0.085;
  const zPouch = spineFrontZ(0, yPouch, 0.062);
  addMesh(root, 'AF_AcornBody', new THREE.SphereGeometry(1.0, 16, 12), 'Mat_Primary', {
    pos: [0, yPouch - 0.022, zPouch],
    scale: [0.115, 0.095, 0.054],
  });
  addMesh(root, 'AF_AcornCap', new THREE.SphereGeometry(1.0, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), 'Mat_PrimaryDark', {
    pos: [0, yPouch + 0.014, zPouch + 0.008],
    scale: [0.128, 0.072, 0.062],
  });
  addMesh(root, 'AF_AcornStem', new THREE.SphereGeometry(0.018, 10, 8), 'Mat_Secondary', {
    pos: [0, yPouch + 0.082, zPouch + 0.016],
    outlineWeight: 0,
  });

  // Little oak-leaf pin on upper-right lapel
  addMesh(root, 'AF_LeafPin', new THREE.SphereGeometry(1.0, 12, 8), 'Mat_Accent', {
    pos: [0.155, 0.115, spineFrontZ(0.155, 0.115, 0.064)],
    rot: [0.15, 0.36, 0.45],
    scale: [0.052, 0.032, 0.018],
  });

  return root;
}

const BUILDERS: Readonly<Record<ProceduralCosmetic3DId, () => THREE.Group>> = {
  bunny_ears_headband: buildBunnyEarsHeadband,
  clover_leaf_collar: buildCloverLeafCollar,
  prickle_quill_scarf: buildPrickleQuillScarf,
  lily_pad_cloak: buildLilyPadCloak,
  pond_frog_pack: buildPondFrogPack,
  sunbeam_shades: buildSunbeamShades,
  gecko_goggles: buildGeckoGoggles,
  acorn_forager_vest: buildAcornForagerVest,
};

export function hasProceduralCosmetic3DTemplate(itemId: string): itemId is ProceduralCosmetic3DId {
  return Object.prototype.hasOwnProperty.call(BUILDERS, itemId);
}

/**
 * Lazily builds & caches a reusable procedural Three.js cosmetic template for items
 * missing from the GLB pack. Cached templates share geometry buffers across mounts.
 */
export function getProceduralCosmetic3DTemplate(itemId: string): THREE.Group | null {
  if (!hasProceduralCosmetic3DTemplate(itemId)) return null;
  const cached = PROCEDURAL_TEMPLATE_CACHE.get(itemId);
  if (cached) return cached;
  const built = BUILDERS[itemId]();
  PROCEDURAL_TEMPLATE_CACHE.set(itemId, built);
  return built;
}
