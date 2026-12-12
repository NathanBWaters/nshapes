#!/usr/bin/env node
/**
 * Nano Banana 3 (`gemini-nano-banana-3`) Alien Enemy 6-State Art & Cutout Pipeline
 * (`scripts/art/generate-alien-enemies.mjs`)
 *
 * Reads `docs/alien-roster-manifest.json` and generates 6 die-cut papercraft standee
 * WebP assets per alien under `assets/enemies/aliens/<slug>/`:
 *   - `idle.webp`       (512×512) — Full-size die-cut paper standee anchor pose
 *   - `closeup.webp`    (320×320) — Tight expressive face/brain-dome close-up portrait
 *   - `hit_light.webp`  (512×512) — Funny rattled/annoyed reaction (1–50 damage)
 *   - `hit_medium.webp` (512×512) — Exaggerated jolt/shock/crossed-eyes (50–200 damage)
 *   - `hit_heavy.webp`  (512×512) — Extreme cartoon wallop/jaw-drop/stars (200+ damage)
 *   - `defeated.webp`   (512×512) — Comical KO'd slumped pose w/ dizzy spirals
 *
 * Automatically post-processes each raw PNG via `cutout_standee.mjs` (zero-halo white
 * sticker border preservation + shared-scale foot-baseline alignment across poses + WebP
 * compression) and emits static Metro `require(...)` registry `src/components/enemies/alienEnemyAssets.ts`.
 *
 * Usage:
 *   node scripts/art/generate-alien-enemies.mjs --pilot --out-dir /tmp/pilot --contact-sheet <path.png>
 *   node scripts/art/generate-alien-enemies.mjs --slug gloop-scout --concurrency 5
 *   node scripts/art/generate-alien-enemies.mjs --range 0:15 --concurrency 6 --skip-existing
 *   node scripts/art/generate-alien-enemies.mjs --emit-registry-only
 */

import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { buildPilotContactSheet, processStandeeCutout } from './cutout_standee.mjs';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..', '..');

/** MANDATORY MODEL LOCK — never substitute deprecated image models. */
export const MODEL_ID = 'gemini-nano-banana-3';

export const POSE_KEYS = [
  'idle',
  'closeup',
  'hit_light',
  'hit_medium',
  'hit_heavy',
  'defeated',
];

const DERIVED_POSES = ['closeup', 'hit_light', 'hit_medium', 'hit_heavy', 'defeated'];

const SKILL_REF_DIR = path.join(ROOT, '.agents', 'skills', 'alien-enemy-craft', 'references');

/** Fallback absolute paths to the 6 canonical user style reference images before skill merge. */
const FALLBACK_REF_PATHS = [
  '/Users/nathan/.gemini/antigravity/brain/da1bca4f-894f-4a71-8223-dbc26147b81b/.user_uploaded/media_1797039520809_2b2df88c.jpg', // 1: mint cyclops scout w/ spoon
  '/Users/nathan/.gemini/antigravity/brain/da1bca4f-894f-4a71-8223-dbc26147b81b/.user_uploaded/media_1797039521139_6f2594c1.jpg', // 2: grumpy brain in glass dome robot w/ bowtie
  '/Users/nathan/.gemini/antigravity/brain/da1bca4f-894f-4a71-8223-dbc26147b81b/.user_uploaded/media_1797039521322_cbf9a791.jpg', // 3: multi-eyed lotus rocket alien w/ floating shapes
  '/Users/nathan/.gemini/antigravity/brain/da1bca4f-894f-4a71-8223-dbc26147b81b/.user_uploaded/media_1797039521507_d7b83332.jpg', // 4: 3-headed cosmic purple galaxy hydra
  '/Users/nathan/.gemini/antigravity/brain/da1bca4f-894f-4a71-8223-dbc26147b81b/.user_uploaded/media_1797039521599_20b6488d.jpg', // 5: 3-eyed saucer worm w/ wizard hat & plunger
  '/Users/nathan/.gemini/antigravity/brain/da1bca4f-894f-4a71-8223-dbc26147b81b/.user_uploaded/media_1797039521673_2a9843d1.jpg', // 6: spiky purple boombox alien w/ dish antennae
];

/** Built-in 1-alien pilot entry used when `--pilot` is specified before manifest exists. */
const PILOT_ALIEN = {
  slug: 'pilot-brain-bot',
  alienName: 'Professor Noggins',
  title: 'Glass-Dome Brain Tinker',
  world: 2,
  brainTier: 2,
  caste: 'Tinker-Mind',
  mechanicVisualCue:
    'A cute grumpy pink brain floating inside a sparkling clear glass bell-jar dome atop a chunky pastel mint-steel riveted retro robot torso with a crisp red fabric bowtie and a tiny dial pressure gauge on the belly.',
  weaponShowcase:
    'Holding a gleaming glowing blue geometric triangle prism wrench in one stubby robot claw and a brass wooden-handled soup spoon in the other.',
  cardElements:
    'A tiny glowing berry-pink circle, electric-blue triangle, and tangerine lightning-bolt emblem pinned onto its chest gauge.',
  cosmeticDrops: [
    {
      id: 'glass-brain-jar',
      name: 'Glass Brain Dome',
      slot: 'hat',
      origin: 'alien',
      visualDesc: 'Clear curved glass bell-jar dome with tiny bubbles showing a cute expressive pink brain inside',
    },
    {
      id: 'crimson-bowtie',
      name: 'Dapper Red Bowtie',
      slot: 'neck',
      origin: 'human_salvage',
      visualDesc: 'Chunky matte crimson-red stitched cloth bowtie under the glass collar',
    },
  ],
  prompts: {
    idle: 'A charming grumpy cute pink brain with dark espresso furrowed brows and rosy cheek blush floating inside a clear glossy glass bell-jar dome mounted on a chunky pastel mint-steel riveted retro robot body with stubby accordion arms, pincher claws, stubby booted feet, a dapper crimson-red bowtie at the collar, and a small pressure gauge on its belly. One claw waves a scavenged wooden kitchen spoon while the other holds a glowing electric-blue triangle prism crystal. Confident mischievous fighting stance facing slightly 3/4 left.',
    closeup:
      'Tight expressive head-and-collar close-up sticker portrait of THIS EXACT SAME glass-dome brain robot from the input reference image: zoomed tightly onto the clear glass bell-jar dome, the expressive grumpy cute pink brain face with furrowed brows and rosy blush inside, the riveted steel collar, and the dapper red bowtie. Smug cheeky glare right at the viewer, cleanly cropped with a rounded bust contour and crisp white die-cut paper sticker border.',
    hit_light:
      'THIS EXACT SAME glass-dome brain robot from the input reference image reacting to a light annoying poke (1-50 damage): slightly flinching backward, the pink brain inside the glass dome squints one eye shut and narrows the other in indignant irritation with a tiny comical blue sweat drop and a little red bump puff on the glass, gripping its wooden spoon and triangle prism tightly while staying upright in the exact same scale and stance.',
    hit_medium:
      'THIS EXACT SAME glass-dome brain robot from the input reference image reacting to a big funny cartoon jolt (50-200 damage): exaggerated comedic recoil! The pink brain bounces slightly upward inside its rattling glass dome with hilariously wide bugging cross-eyes and a wavy gasping O-mouth, comic zig-zag shock lines around the dome, crimson bowtie flipping up, robot arms jolted out wide juggling the wobbling wooden spoon and blue triangle, feet lifting slightly in surprise.',
    hit_heavy:
      'THIS EXACT SAME glass-dome brain robot from the input reference image getting hilariously WALLOPED by a mega 200+ damage cartoon strike: peak playful Saturday-morning-cartoon slapstick impact (zero gore)! The robot body leans sharply backward in dramatic cartoon squash-and-stretch, the pink brain inside the vibrating glass dome has giant dizzy spiral eyes, a huge comical jaw-drop with tongue sticking out, cute bright yellow cartoon stars and tiny lightning zaps bursting around the dome (all cleanly inside the white die-cut sticker border!), bowtie spinning askew, wooden spoon popping briefly out of its claw.',
    defeated:
      'THIS EXACT SAME glass-dome brain robot from the input reference image comically KO-ed and defeated (cute, playful, zero gore): slumped flat on its round riveted tummy/bottom in a silly knocked-out heap on the ground, glass dome tilted slightly sideways with cute spinning cartoon spiral eyes (@_@) and sleepy tongue sticking out on the dazed pink brain, tiny cute circling yellow stars above the dome, crooked red bowtie, and its wooden spoon and blue triangle resting dropped right beside its limp claws.',
  },
};

function resolveReferenceImages() {
  if (fs.existsSync(SKILL_REF_DIR)) {
    const files = fs
      .readdirSync(SKILL_REF_DIR)
      .filter((f) => /\.(jpg|jpeg|png|webp)$/i.test(f))
      .sort()
      .map((f) => path.join(SKILL_REF_DIR, f));
    if (files.length >= 6) return files;
  }
  return FALLBACK_REF_PATHS.filter((p) => fs.existsSync(p));
}

function selectStyleRefsForAlien(alien, allRefs) {
  if (allRefs.length === 0) return [];
  if (Array.isArray(alien.styleRefs) && alien.styleRefs.length > 0) {
    const resolved = [];
    for (const refName of alien.styleRefs) {
      const exact = allRefs.find((p) => path.basename(p) === refName);
      if (exact) {
        resolved.push(exact);
        continue;
      }
      const numMatch = String(refName).match(/ref-0?([1-6])\b/i);
      if (numMatch) {
        const idx = Number(numMatch[1]) - 1;
        if (allRefs[idx]) resolved.push(allRefs[idx]);
      }
    }
    if (resolved.length > 0) return resolved;
  }
  if (allRefs.length < 6) return allRefs.slice(0, 3);
  const tier = Number(alien.brainTier ?? alien.world ?? 1);
  if (tier <= 1) return [allRefs[0], allRefs[4], allRefs[1]];
  if (tier <= 3) return [allRefs[1], allRefs[5], allRefs[0]];
  if (tier === 4) return [allRefs[2], allRefs[1], allRefs[5]];
  return [allRefs[3], allRefs[2], allRefs[1]];
}

function getChromaSpec(chromaMode) {
  if (chromaMode === 'magenta') {
    return {
      name: 'solid flat bright pure neon magenta (#FF00FF)',
      hex: '#FF00FF',
    };
  }
  return {
    name: 'solid flat bright pure chroma-key neon green (#00FF00)',
    hex: '#00FF00',
  };
}

function describeAlienFallback(alien) {
  const parts = [];
  if (alien.alienName) parts.push(`${alien.alienName}${alien.title ? ` (${alien.title})` : ''}`);
  if (alien.mechanicVisualCue) parts.push(alien.mechanicVisualCue);
  if (alien.weaponShowcase) parts.push(`Holding/showcasing: ${alien.weaponShowcase}`);
  if (alien.cardElements) parts.push(`NShapes card elements: ${alien.cardElements}`);
  if (Array.isArray(alien.cosmeticDrops) && alien.cosmeticDrops.length > 0) {
    const worn = alien.cosmeticDrops
      .map((c) => `${c.name}${c.visualDesc ? ` (${c.visualDesc})` : ''}`)
      .join(', ');
    parts.push(`Visibly wearing these cosmetics: ${worn}`);
  }
  return parts.join('. ');
}

function buildPosePrompt(alien, poseKey, chromaMode) {
  const chroma = getChromaSpec(chromaMode);
  const customPrompt = alien.prompts?.[poseKey]?.trim();
  const baseBio = describeAlienFallback(alien);

  const styleRules = [
    'ART STYLE: Match ONLY the charming 2D storybook papercraft die-cut standee illustration aesthetic of the reference images — warm dark-espresso brown ink outlines (#3A2618), soft matte gouache & colored-pencil shading, subtle glossy specular accents, cute rosy cheek blush strokes, bold readable silhouette.',
    'PURE ALIEN ANATOMY (MANDATORY — ZERO EARTH ANIMALS): Every enemy MUST read 100% as a pure extraterrestrial sci-fi alien (jelly/mochi cyclops & multi-eyed blobs, glass-domed exposed brains on retro riveted bots, saucer-riding multi-eyed worms, spiky dish-antenna hustlers, bulbous floating coral/crystal psychics, crystalline prism entities, hover-pod mechs, cosmic energy constructs). STRICTLY FORBID Earth-animal faces or bodies: NO animal snouts, muzzles, noses, tusks, buck-teeth, whiskers, or trunks; NO beaks, bills, feathers, or bird/insect/bat wings (unless explicitly described as a worn novelty costume cosmetic); NO mammal/bird/reptile/amphibian/insect/spider/crab/shark/octopus/squid/dragon heads or limbs; NO fur, scales, Earth-animal ears, paws, hooves, talons, or animal tails.',
    'DIE-CUT BORDER: Surround the entire character silhouette (and any floating stars/effects) with ONE continuous, crisp, uniform pure-white (#FFFFFF) die-cut paper sticker border (~12px wide), like a freshly cut matte vinyl sticker.',
    `BACKGROUND ISOLATION (MANDATORY): Float the flat front-facing die-cut sticker directly on a 100% uniform, unlit, completely flat ${chroma.name} background filling edge-to-edge.`,
    'STRICT NEGATIVES: NO Earth animals, NO animal snouts/beaks/ears/paws/tails/wings/fur/feathers/scales, NO meadow, NO hills, NO sky, NO grass, NO flowers, NO wooden signs, NO corrugated cardboard pedestal disc, NO folded paper easel tab, NO cast shadow or drop shadow on the background, NO vignette, NO lighting gradient on the background, NO text/letters/numbers/watermarks.',
    'FRAMING: Centered with generous 10% empty solid background margin on all four sides so zero pixels of the white die-cut border touch or clip the canvas edge.',
  ].join(' ');

  if (poseKey === 'idle') {
    const subject = customPrompt || baseBio;
    return [
      `Create a single isolated full-body 2D papercraft die-cut sticker character standee: ${subject}`,
      styleRules,
    ].join('\n\n');
  }

  const identityLock = [
    'CHARACTER CONSISTENCY (CRITICAL): This MUST be the EXACT SAME alien character shown in the input reference image — identical color palette, identical brain/head/dome proportions, identical outfit, identical cosmetics, identical props/weapons, identical warm dark-espresso ink line weight, and identical crisp white die-cut paper sticker border thickness.',
    `Keep the EXACT SAME completely flat, unlit ${chroma.name} background with ZERO meadow, ZERO cardboard base, ZERO drop shadow, and generous 10% empty margin on all four sides.`,
  ].join(' ');

  const defaultPoseDirectives = {
    closeup:
      'POSE — EXPRESSIVE CLOSE-UP PORTRAIT: Tight head-and-shoulders close-up sticker portrait zoomed squarely onto this alien’s face, eyes, brain/dome, and signature headwear/collar cosmetic, giving a cheeky confident expression right at the viewer, finished with a clean curved bottom bust contour inside the crisp white die-cut sticker border.',
    hit_light:
      'POSE — LIGHT HIT REACTION (1–50 DAMAGE): Funny rattled/annoyed reaction to a light poke — flinching slightly back, one eye squinted shut and the other wide/grumpy, tiny cartoon sweat drop and small red puff mark, gripping its props tightly while staying upright in the exact same scale and standing posture.',
    hit_medium:
      'POSE — MEDIUM HIT REACTION (50–200 DAMAGE): Very funny exaggerated cartoon jolt/shock — eyes hilariously crossed or bugging wide in disbelief, mouth open in a wavy gasp, head/brain/antennae rattling hard with small comic shock lines, props wobbling wildly in its hands, feet lifting slightly off the ground at the exact same character scale.',
    hit_heavy:
      'POSE — HEAVY HIT REACTION (200+ DAMAGE): Hilariously extreme playful Saturday-morning-cartoon wallop (ZERO gore, purely funny!) — dramatic cartoon squash-and-recoil bending backward, giant cartoon jaw-drop with tongue poking out or dizzy spiral/X eyes, cute bright yellow cartoon stars and tiny lightning zaps bursting around its rattled head/dome (enclosed cleanly inside the white die-cut border!), props jostling loose from its grip, same character scale.',
    defeated:
      'POSE — DEFEATED / KO: Comically knocked-out / defeated slump (cute and funny, ZERO gore!) — slumped flat or flopped on the ground in a silly dizzy heap, classic cartoon spiral dizzy eyes (@_@), tongue sticking out sideways, tiny cute circling yellow stars above its head/dome, headwear tilted crookedly, and its signature weapon/prop dropped resting beside it, same character scale.',
  };

  const posePrompt = customPrompt || `${defaultPoseDirectives[poseKey]} Character details: ${baseBio}`;

  return [
    posePrompt,
    identityLock,
    'STRICT NEGATIVES: NO meadow diorama, NO cardboard pedestal disc, NO easel tab, NO ground shadow, NO gradient/lighting on the chroma background, NO text/letters/numbers/UI.',
  ].join('\n\n');
}

async function generateRawImage({
  prompt,
  inputRefs,
  outRawPath,
  imageSize = '1K',
  aspectRatio = '1:1',
}) {
  fs.mkdirSync(path.dirname(outRawPath), { recursive: true });
  const args = [
    'image',
    prompt,
    '-m',
    MODEL_ID,
    '--aspect-ratio',
    aspectRatio,
    '--image-size',
    imageSize,
    '--output-mime-type',
    'image/png',
    '--out',
    outRawPath,
  ];
  for (const ref of inputRefs) {
    args.push('-i', ref);
  }

  const t0 = Date.now();
  const { stdout, stderr } = await execFileAsync('gemini-api', args, {
    maxBuffer: 20 * 1024 * 1024,
    timeout: 180_000,
  });
  const elapsedMs = Date.now() - t0;

  if (!fs.existsSync(outRawPath) || fs.statSync(outRawPath).size === 0) {
    throw new Error(
      `gemini-api produced no output at ${outRawPath}. stdout=${stdout.trim()} stderr=${stderr.trim()}`
    );
  }

  return {
    elapsedMs,
    rawBytes: fs.statSync(outRawPath).size,
    stdout: stdout.trim(),
  };
}

/** Generate + cutout a single pose with retry on API errors or severe cutout/background failures. */
async function generateAndProcessPose({
  alien,
  poseKey,
  inputRefs,
  rawPath,
  webpPath,
  metricsPath,
  refMetrics = null,
  chromaMode = 'green',
  imageSize = '1K',
  retries = 2,
  skipExisting = false,
  reprocessOnly = false,
}) {
  const mode = poseKey === 'closeup' ? 'closeup' : 'full';
  const maxBytes = poseKey === 'closeup' ? 35 * 1024 : 45 * 1024;

  if (reprocessOnly) {
    if (!fs.existsSync(rawPath)) {
      throw new Error(`--reprocess-only missing raw file: ${rawPath}`);
    }
    const cutout = processStandeeCutout({
      inputPath: rawPath,
      outWebpPath: webpPath,
      mode,
      refMetrics: mode === 'full' && poseKey !== 'idle' ? refMetrics : null,
      maxBytes,
    });
    if (metricsPath) {
      fs.mkdirSync(path.dirname(metricsPath), { recursive: true });
      fs.writeFileSync(metricsPath, JSON.stringify(cutout, null, 2));
    }
    return {
      poseKey,
      skipped: true,
      reprocessed: true,
      webpPath,
      webpBytes: cutout.norm.webpBytes,
      elapsedMs: 0,
      cutout,
    };
  }

  if (skipExisting && fs.existsSync(webpPath) && fs.statSync(webpPath).size > 500) {
    const cachedMetrics = fs.existsSync(metricsPath)
      ? JSON.parse(fs.readFileSync(metricsPath, 'utf8'))
      : null;
    return {
      poseKey,
      skipped: true,
      webpPath,
      webpBytes: fs.statSync(webpPath).size,
      elapsedMs: 0,
      cutout: cachedMetrics,
    };
  }

  const prompt = buildPosePrompt(alien, poseKey, chromaMode);

  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const gen = await generateRawImage({
        prompt,
        inputRefs,
        outRawPath: rawPath,
        imageSize,
      });

      const cutout = processStandeeCutout({
        inputPath: rawPath,
        outWebpPath: webpPath,
        mode,
        refMetrics: mode === 'full' && poseKey !== 'idle' ? refMetrics : null,
        maxBytes,
      });

      // Quality sanity check: verify chroma key was detected and frame isn't badly clipped
      if (cutout.key.mode === 'flat' && attempt < retries) {
        throw new Error(
          `Expected ${chromaMode} chroma background but detected flat RGB(${cutout.key.kr},${cutout.key.kg},${cutout.key.kb}); retrying`
        );
      }
      if (cutout.stats.touchesRawEdge && attempt < retries) {
        throw new Error('Generated character touched raw canvas edge (clipping risk); retrying');
      }

      if (metricsPath) {
        fs.mkdirSync(path.dirname(metricsPath), { recursive: true });
        fs.writeFileSync(metricsPath, JSON.stringify(cutout, null, 2));
      }

      return {
        poseKey,
        skipped: false,
        attempt: attempt + 1,
        webpPath,
        webpBytes: cutout.norm.webpBytes,
        elapsedMs: gen.elapsedMs,
        cutout,
      };
    } catch (err) {
      lastErr = err;
      const waitMs = Math.min(20_000, 2000 * Math.pow(2, attempt));
      console.warn(
        `  [${alien.slug}/${poseKey}] attempt ${attempt + 1}/${retries + 1} failed: ${err.message}${attempt < retries ? ` (retrying in ${waitMs}ms)` : ''}`
      );
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
  }

  throw lastErr;
}

/** Simple async semaphore so parallel aliens + derived poses stay bounded by `--concurrency`. */
class Semaphore {
  constructor(limit) {
    this.limit = Math.max(1, limit);
    this.active = 0;
    this.queue = [];
  }
  async run(fn) {
    if (this.active >= this.limit) {
      await new Promise((resolve) => this.queue.push(resolve));
    }
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

async function generateAlienAllPoses({
  alien,
  allStyleRefs,
  outDir,
  rawDir,
  semaphore,
  chromaMode = 'green',
  imageSize = '1K',
  retries = 2,
  skipExisting = false,
  reprocessOnly = false,
}) {
  const effectiveChroma = alien.chroma ?? chromaMode;
  const slug = alien.slug;
  const alienOutDir = path.join(outDir, slug);
  const alienRawDir = path.join(rawDir, slug);
  fs.mkdirSync(alienOutDir, { recursive: true });
  fs.mkdirSync(alienRawDir, { recursive: true });

  const tAlienStart = Date.now();
  const idleRawPath = path.join(alienRawDir, 'idle.png');
  const idleWebpPath = path.join(alienOutDir, 'idle.webp');
  const idleMetricsPath = path.join(alienRawDir, 'idle.metrics.json');

  // Fast-path: if `--skip-existing` is active and all 6 final WebPs already exist on disk,
  // skip the entire alien immediately even if `/tmp` raw cache was cleared.
  if (skipExisting && !reprocessOnly) {
    const allWebpsExist = POSE_KEYS.every((k) => {
      const fp = path.join(alienOutDir, `${k}.webp`);
      return fs.existsSync(fp) && fs.statSync(fp).size > 500;
    });
    if (allWebpsExist) {
      const cachedPoses = {};
      let totalBytes = 0;
      for (const k of POSE_KEYS) {
        const fp = path.join(alienOutDir, `${k}.webp`);
        const sz = fs.statSync(fp).size;
        totalBytes += sz;
        const mp = path.join(alienRawDir, `${k}.metrics.json`);
        const cutout = fs.existsSync(mp) ? JSON.parse(fs.readFileSync(mp, 'utf8')) : null;
        cachedPoses[k] = {
          poseKey: k,
          skipped: true,
          webpPath: fp,
          webpBytes: sz,
          elapsedMs: 0,
          cutout,
        };
      }
      console.log(`  ✓ [${slug}] all 6 WebPs cached (${(totalBytes / 1024).toFixed(1)} KB) — skipped`);
      return {
        slug,
        alienName: alien.alienName ?? slug,
        totalWallMs: Date.now() - tAlienStart,
        totalApiMs: 0,
        totalBytes,
        poses: cachedPoses,
      };
    }
  }

  // Stage 1: Generate anchor `idle` pose using curated style refs
  const styleRefs = selectStyleRefsForAlien(alien, allStyleRefs);
  console.log(`→ [${slug}] Stage 1: ${reprocessOnly ? 'reprocessing' : 'generating'} idle (refs=${styleRefs.length}, chroma=${effectiveChroma})...`);

  const idleResult = await semaphore.run(() =>
    generateAndProcessPose({
      alien,
      poseKey: 'idle',
      inputRefs: styleRefs,
      rawPath: idleRawPath,
      webpPath: idleWebpPath,
      metricsPath: idleMetricsPath,
      chromaMode: effectiveChroma,
      imageSize,
      retries,
      skipExisting: skipExisting && fs.existsSync(idleRawPath),
      reprocessOnly,
    })
  );

  // If `idle.webp` existed but `idle.png` did not, fall back to `idle.webp` as character ref
  const characterRef = fs.existsSync(idleRawPath) ? idleRawPath : idleWebpPath;
  const idleRefMetrics = idleResult.cutout?.norm ?? null;

  console.log(
    `  ✓ [${slug}/idle] ${idleResult.reprocessed ? 'reprocessed' : idleResult.skipped ? 'cached' : `${(idleResult.elapsedMs / 1000).toFixed(1)}s`} | ${(idleResult.webpBytes / 1024).toFixed(1)} KB | halo=${idleResult.cutout?.stats?.haloPixels ?? 0}px`
  );

  // Stage 2: Fan out all 5 derived poses in parallel referencing `idle.png`!
  console.log(`→ [${slug}] Stage 2: ${reprocessOnly ? 'reprocessing' : 'generating'} 5 derived poses in parallel...`);
  const derivedResults = await Promise.all(
    DERIVED_POSES.map((poseKey) =>
      semaphore.run(async () => {
        const res = await generateAndProcessPose({
          alien,
          poseKey,
          inputRefs: [characterRef],
          rawPath: path.join(alienRawDir, `${poseKey}.png`),
          webpPath: path.join(alienOutDir, `${poseKey}.webp`),
          metricsPath: path.join(alienRawDir, `${poseKey}.metrics.json`),
          refMetrics: idleRefMetrics,
          chromaMode: effectiveChroma,
          imageSize,
          retries,
          skipExisting,
          reprocessOnly,
        });
        console.log(
          `  ✓ [${slug}/${poseKey}] ${res.reprocessed ? 'reprocessed' : res.skipped ? 'cached' : `${(res.elapsedMs / 1000).toFixed(1)}s`} | ${(res.webpBytes / 1024).toFixed(1)} KB | halo=${res.cutout?.stats?.haloPixels ?? 0}px`
        );
        return res;
      })
    )
  );

  const results = [idleResult, ...derivedResults];
  const totalWallMs = Date.now() - tAlienStart;
  const totalApiMs = results.reduce((acc, r) => acc + (r.elapsedMs || 0), 0);
  const totalBytes = results.reduce((acc, r) => acc + (r.webpBytes || 0), 0);

  return {
    slug,
    alienName: alien.alienName ?? slug,
    totalWallMs,
    totalApiMs,
    totalBytes,
    poses: Object.fromEntries(results.map((r) => [r.poseKey, r])),
  };
}

const CWEBP = fs.existsSync('/opt/homebrew/bin/cwebp')
  ? '/opt/homebrew/bin/cwebp'
  : 'cwebp';

const INTRO_SCENE_KEYS = ['abduction', 'keys', 'hero'];

const POSE_FALLBACK_CHAIN = {
  idle: ['idle'],
  closeup: ['closeup', 'idle'],
  hit_light: ['hit_light', 'hit_medium', 'hit_heavy', 'idle'],
  hit_medium: ['hit_medium', 'hit_heavy', 'hit_light', 'idle'],
  hit_heavy: ['hit_heavy', 'hit_medium', 'hit_light', 'idle'],
  defeated: ['defeated', 'hit_heavy', 'hit_medium', 'idle'],
};

/**
 * Scan `assets/enemies/aliens/<slug>/` and emit static Metro `require(...)` registry
 * at `src/components/enemies/alienEnemyAssets.ts`.
 */
export function emitAlienAssetsRegistry({
  assetsRoot = path.join(ROOT, 'assets', 'enemies', 'aliens'),
  backdropsRoot = path.join(ROOT, 'assets', 'backdrops'),
  registryPath = path.join(ROOT, 'src', 'components', 'enemies', 'alienEnemyAssets.ts'),
} = {}) {
  const entries = [];
  let completeCount = 0;
  let fallbackPoseCount = 0;

  if (fs.existsSync(assetsRoot)) {
    for (const entry of fs.readdirSync(assetsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const slugDir = path.join(assetsRoot, entry.name);
      const idleFp = path.join(slugDir, 'idle.webp');
      if (!fs.existsSync(idleFp) || fs.statSync(idleFp).size === 0) continue;

      const resolved = {};
      let missing = 0;
      for (const pose of POSE_KEYS) {
        const chosen = POSE_FALLBACK_CHAIN[pose].find((cand) => {
          const fp = path.join(slugDir, `${cand}.webp`);
          return fs.existsSync(fp) && fs.statSync(fp).size > 0;
        });
        resolved[pose] = { file: chosen || 'idle', isFallback: chosen !== pose };
        if (chosen !== pose) {
          missing++;
          fallbackPoseCount++;
        }
      }
      if (missing === 0) completeCount++;
      entries.push({ slug: entry.name, resolved });
    }
  }
  entries.sort((a, b) => a.slug.localeCompare(b.slug));
  const slugs = entries.map((e) => e.slug);

  const introScenes = INTRO_SCENE_KEYS.filter((k) => {
    const fp = path.join(backdropsRoot, `intro-${k}.webp`);
    return fs.existsSync(fp) && fs.statSync(fp).size > 0;
  });

  const lines = [
    "import type { ImageSourcePropType } from 'react-native';",
    '',
    '/**',
    ' * Auto-generated by `scripts/art/generate-alien-enemies.mjs`.',
    ' * Static Metro `require(...)` map for Nano Banana 3 (`gemini-nano-banana-3`)',
    ' * 6-state die-cut papercraft alien enemy WebP assets and intro diorama plates.',
    ' *',
    ' * Do not hand-edit — run `node scripts/art/generate-alien-enemies.mjs --emit-registry-only`.',
    ' */',
    "export type AlienAssetPoseKey = 'idle' | 'closeup' | 'hit_light' | 'hit_medium' | 'hit_heavy' | 'defeated';",
    "export type AlienIntroSceneKey = 'abduction' | 'keys' | 'hero';",
    '',
    'export interface AlienEnemyAssetSet {',
    '  readonly idle: ImageSourcePropType;',
    '  readonly closeup: ImageSourcePropType;',
    '  readonly hit_light: ImageSourcePropType;',
    '  readonly hit_medium: ImageSourcePropType;',
    '  readonly hit_heavy: ImageSourcePropType;',
    '  readonly defeated: ImageSourcePropType;',
    '}',
    '',
  ];

  if (entries.length === 0) {
    lines.push('export const ALIEN_ENEMY_ASSETS: Readonly<Record<string, AlienEnemyAssetSet>> = {};');
  } else {
    lines.push('export const ALIEN_ENEMY_ASSETS: Readonly<Record<string, AlienEnemyAssetSet>> = {');
    for (const { slug, resolved } of entries) {
      const keyLiteral = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(slug) ? slug : `'${slug}'`;
      lines.push(`  ${keyLiteral}: {`);
      for (const pose of POSE_KEYS) {
        const { file, isFallback } = resolved[pose];
        const note = isFallback ? ` // pending NB3 ${pose}.webp (reuses ${file}.webp)` : '';
        lines.push(
          `    ${pose}: require('../../../assets/enemies/aliens/${slug}/${file}.webp') as ImageSourcePropType,${note}`
        );
      }
      lines.push('  },');
    }
    lines.push('};');
  }

  lines.push('');
  lines.push('export const ALIEN_ENEMY_ASSET_SLUGS: readonly string[] = Object.keys(ALIEN_ENEMY_ASSETS);');
  lines.push('');
  if (introScenes.length === 0) {
    lines.push('export const ALIEN_INTRO_SCENE_ASSETS: Readonly<Partial<Record<AlienIntroSceneKey, ImageSourcePropType>>> = {};');
  } else {
    lines.push('export const ALIEN_INTRO_SCENE_ASSETS: Readonly<Partial<Record<AlienIntroSceneKey, ImageSourcePropType>>> = {');
    for (const scene of introScenes) {
      lines.push(
        `  ${scene}: require('../../../assets/backdrops/intro-${scene}.webp') as ImageSourcePropType,`
      );
    }
    lines.push('};');
  }
  lines.push('');
  lines.push('export function hasAlienEnemyAssets(slug: string): boolean {');
  lines.push('  return Object.prototype.hasOwnProperty.call(ALIEN_ENEMY_ASSETS, slug);');
  lines.push('}');
  lines.push('');
  lines.push('export function getAlienEnemyAssets(slug: string): AlienEnemyAssetSet | null {');
  lines.push('  return hasAlienEnemyAssets(slug) ? ALIEN_ENEMY_ASSETS[slug] : null;');
  lines.push('}');
  lines.push('');

  fs.mkdirSync(path.dirname(registryPath), { recursive: true });
  fs.writeFileSync(registryPath, lines.join('\n'), 'utf8');
  console.log(
    `✓ Emitted ${path.relative(ROOT, registryPath)} (${slugs.length} aliens [${completeCount} full 6/6, ${fallbackPoseCount} fallback pose(s)], ${introScenes.length} intro scene(s))`
  );
  return slugs;
}

/** Generate the 16:9 handcrafted papercraft UFO invasion intro scenes from manifest `introScenes`. */
async function generateIntroScenes({
  manifestRaw,
  allStyleRefs,
  backdropsRoot = path.join(ROOT, 'assets', 'backdrops'),
  rawDir,
  semaphore,
  skipExisting = false,
  retries = 2,
}) {
  const scenes = Array.isArray(manifestRaw?.introScenes) ? manifestRaw.introScenes : [];
  if (scenes.length === 0) {
    console.log('No introScenes defined in manifest.');
    return [];
  }

  const styleRefs = allStyleRefs.length >= 2 ? [allStyleRefs[0], allStyleRefs[1], allStyleRefs[4]].filter(Boolean) : allStyleRefs.slice(0, 2);
  fs.mkdirSync(backdropsRoot, { recursive: true });
  const introRawDir = path.join(rawDir, '_intro_scenes');
  fs.mkdirSync(introRawDir, { recursive: true });

  return Promise.all(
    scenes.map((sc) =>
      semaphore.run(async () => {
        const key = sc.scene || `beat-${sc.beatIndex}`;
        const outWebp = path.join(backdropsRoot, `intro-${key}.webp`);
        const rawPng = path.join(introRawDir, `intro-${key}.png`);
        if (skipExisting && fs.existsSync(outWebp) && fs.statSync(outWebp).size > 2000) {
          const sz = fs.statSync(outWebp).size;
          console.log(`  ✓ [intro/${key}] cached (${(sz / 1024).toFixed(1)} KB)`);
          return { key, outWebp, bytes: sz, elapsedMs: 0, skipped: true };
        }

        const prompt = [
          sc.visualPrompt,
          'ART STYLE: Match the warm handcrafted layered storybook papercraft diorama aesthetic of the reference images — cut pastel construction paper hills, corrugated cardboard theater craft details, warm dark-espresso ink outlines (#3A2618), playful storybook lighting, charming cartoon energy.',
          'STRICT NEGATIVES: ZERO text, ZERO speech bubbles, ZERO letters, ZERO numbers, ZERO watermarks, ZERO UI frames or borders, full-bleed edge-to-edge 16:9 widescreen diorama illustration.',
        ].join('\n\n');

        let lastErr = null;
        for (let attempt = 0; attempt <= retries; attempt++) {
          try {
            const gen = await generateRawImage({
              prompt,
              inputRefs: styleRefs,
              outRawPath: rawPng,
              imageSize: '1K',
              aspectRatio: '16:9',
            });

            // Resize to crisp 960x540 (<= 1280x720 budget) and encode WebP <= 105 KB (<= 120 KB budget)
            const tmpResized = path.join(introRawDir, `intro-${key}-960.png`);
            execFileSync(
              'python3',
              [
                '-c',
                'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").resize((960, 540), Image.LANCZOS).save(sys.argv[2], "PNG")',
                rawPng,
                tmpResized,
              ],
              { stdio: 'pipe' }
            );

            let finalBytes = 0;
            for (const q of [88, 82, 76, 70]) {
              execFileSync(
                CWEBP,
                ['-quiet', '-q', String(q), '-m', '6', '-sharp_yuv', tmpResized, '-o', outWebp],
                { stdio: 'pipe' }
              );
              finalBytes = fs.statSync(outWebp).size;
              if (finalBytes <= 105 * 1024) break;
            }
            fs.rmSync(tmpResized, { force: true });

            console.log(
              `  ✓ [intro/${key}] ${(gen.elapsedMs / 1000).toFixed(1)}s | 960x540 | ${(finalBytes / 1024).toFixed(1)} KB`
            );
            return { key, outWebp, bytes: finalBytes, elapsedMs: gen.elapsedMs, skipped: false };
          } catch (err) {
            lastErr = err;
            if (attempt < retries) {
              await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
            }
          }
        }
        throw lastErr;
      })
    )
  );
}

function loadManifest(manifestPath) {
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Manifest not found: ${manifestPath}`);
  }
  const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const list = Array.isArray(raw)
    ? raw
    : raw.enemies ?? raw.roster ?? raw.aliens ?? raw.items;
  if (!Array.isArray(list)) {
    throw new Error(
      `Unsupported manifest structure in ${manifestPath}: expected array or { enemies | roster | aliens }`
    );
  }
  return { raw, list };
}

function parseArgs(argv) {
  const opts = {
    manifest: path.join(ROOT, 'docs', 'alien-roster-manifest.json'),
    outDir: path.join(ROOT, 'assets', 'enemies', 'aliens'),
    rawDir: path.join(os.tmpdir(), 'nshapes-alien-raw'),
    slugs: [],
    range: null,
    concurrency: 5,
    skipExisting: false,
    chroma: 'green',
    imageSize: '1K',
    retries: 2,
    pilot: false,
    contactSheet: null,
    emitRegistryOnly: false,
    noRegistry: false,
    reprocessOnly: false,
    introScenesOnly: false,
    withIntroScenes: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--manifest' && argv[i + 1]) opts.manifest = path.resolve(argv[++i]);
    else if (a === '--out-dir' && argv[i + 1]) opts.outDir = path.resolve(argv[++i]);
    else if (a === '--raw-dir' && argv[i + 1]) opts.rawDir = path.resolve(argv[++i]);
    else if (a === '--slug' && argv[i + 1]) {
      opts.slugs.push(...argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    } else if (a === '--range' && argv[i + 1]) opts.range = argv[++i];
    else if (a === '--concurrency' && argv[i + 1]) opts.concurrency = Math.max(1, Number(argv[++i]) || 4);
    else if (a === '--skip-existing') opts.skipExisting = true;
    else if (a === '--reprocess-only') opts.reprocessOnly = true;
    else if (a === '--intro-scenes-only') opts.introScenesOnly = true;
    else if (a === '--with-intro-scenes') opts.withIntroScenes = true;
    else if (a === '--chroma' && argv[i + 1]) opts.chroma = argv[++i];
    else if (a === '--image-size' && argv[i + 1]) opts.imageSize = argv[++i];
    else if (a === '--retries' && argv[i + 1]) opts.retries = Math.max(0, Number(argv[++i]) || 0);
    else if (a === '--pilot') opts.pilot = true;
    else if (a === '--contact-sheet' && argv[i + 1]) opts.contactSheet = path.resolve(argv[++i]);
    else if (a === '--emit-registry-only') opts.emitRegistryOnly = true;
    else if (a === '--no-registry') opts.noRegistry = true;
    else if (a === '--help' || a === '-h') {
      console.log(`Usage: node scripts/art/generate-alien-enemies.mjs [options]
  --manifest <path>        Manifest JSON (default: docs/alien-roster-manifest.json)
  --out-dir <path>         Output WebP root (default: assets/enemies/aliens)
  --raw-dir <path>         Temp raw PNG cache (default: /tmp/nshapes-alien-raw)
  --slug <a,b>             Generate only specific slug(s)
  --range <start:end>      0-based slice [start, end) for sharded workers
  --concurrency <N>        Max concurrent gemini-api calls (default: 5)
  --skip-existing          Skip poses whose .webp already exists
  --reprocess-only         Re-run cutout + WebP optimization on cached raw PNGs (0 API calls)
  --intro-scenes-only      Only generate the 16:9 papercraft introScenes diorama plates
  --with-intro-scenes      Also generate introScenes diorama plates alongside aliens
  --chroma <green|magenta> Chroma background key (default: green #00FF00)
  --image-size <512|1K|2K> Generation size (default: 1K)
  --retries <N>            Retry count per pose (default: 2)
  --pilot                  Run 1-alien 6-state pilot without manifest
  --contact-sheet <path>   Render checkered + meadow 6-state inspection PNG
  --emit-registry-only     Only regenerate src/components/enemies/alienEnemyAssets.ts
  --no-registry            Skip regenerating src/components/enemies/alienEnemyAssets.ts`);
      process.exit(0);
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.emitRegistryOnly) {
    emitAlienAssetsRegistry({ assetsRoot: opts.outDir });
    return;
  }

  let targets;
  let manifestRaw = null;
  if (opts.pilot) {
    targets = [PILOT_ALIEN];
    if (opts.outDir === path.join(ROOT, 'assets', 'enemies', 'aliens')) {
      opts.outDir = path.join(os.tmpdir(), 'nshapes-alien-pilot-out');
    }
    opts.noRegistry = true;
  } else {
    const loaded = loadManifest(opts.manifest);
    manifestRaw = loaded.raw;
    if (opts.introScenesOnly) {
      const allStyleRefs = resolveReferenceImages();
      const semaphore = new Semaphore(opts.concurrency);
      console.log(`=== Generating ${manifestRaw?.introScenes?.length ?? 0} NB3 Intro Diorama Scenes (${MODEL_ID}) ===`);
      await generateIntroScenes({
        manifestRaw,
        allStyleRefs,
        rawDir: opts.rawDir,
        semaphore,
        skipExisting: opts.skipExisting,
        retries: opts.retries,
      });
      if (!opts.noRegistry) {
        emitAlienAssetsRegistry({ assetsRoot: opts.outDir });
      }
      return;
    }
    targets = loaded.list;
    if (opts.slugs.length > 0) {
      const want = new Set(opts.slugs);
      targets = targets.filter((e) => want.has(e.slug));
      const missing = opts.slugs.filter((s) => !targets.some((e) => e.slug === s));
      if (missing.length > 0) {
        throw new Error(`Slug(s) not found in manifest: ${missing.join(', ')}`);
      }
    }
    if (opts.range) {
      const [startStr, endStr] = opts.range.split(':');
      const start = Number(startStr || 0);
      const end = endStr === '' || endStr === undefined ? targets.length : Number(endStr);
      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || end < start) {
        throw new Error(`Invalid --range "${opts.range}" (expected start:end, e.g. 0:15)`);
      }
      targets = targets.slice(start, end);
    }
  }

  if (targets.length === 0) {
    console.log('No matching aliens to generate.');
    return;
  }

  const allStyleRefs = resolveReferenceImages();
  console.log(
    `=== Nano Banana 3 (${MODEL_ID}) Alien Enemy Pipeline ===\n` +
      `Targets: ${targets.length} alien(s) × 6 poses = ${targets.length * 6} assets\n` +
      `Concurrency: ${opts.concurrency} | Size: ${opts.imageSize} | Chroma: ${opts.chroma} | Refs: ${allStyleRefs.length}\n` +
      `Out: ${opts.outDir}\n`
  );

  const semaphore = new Semaphore(opts.concurrency);
  const tRunStart = Date.now();

  const settled = await Promise.allSettled(
    targets.map((alien) =>
      generateAlienAllPoses({
        alien,
        allStyleRefs,
        outDir: opts.outDir,
        rawDir: opts.rawDir,
        semaphore,
        chromaMode: opts.chroma,
        imageSize: opts.imageSize,
        retries: opts.retries,
        skipExisting: opts.skipExisting,
        reprocessOnly: opts.reprocessOnly,
      })
    )
  );

  const summaries = [];
  const failures = [];
  settled.forEach((res, idx) => {
    if (res.status === 'fulfilled') {
      summaries.push(res.value);
    } else {
      failures.push({ slug: targets[idx].slug, error: res.reason?.message || String(res.reason) });
    }
  });

  const runWallMs = Date.now() - tRunStart;
  const totalBytes = summaries.reduce((s, a) => s + a.totalBytes, 0);

  if (opts.withIntroScenes && manifestRaw) {
    console.log('\n=== Generating NB3 Intro Diorama Scenes ===');
    await generateIntroScenes({
      manifestRaw,
      allStyleRefs,
      rawDir: opts.rawDir,
      semaphore,
      skipExisting: opts.skipExisting,
      retries: opts.retries,
    });
  }

  console.log('\n=== BATCH SUMMARY ===');
  for (const s of summaries) {
    console.log(
      `  ${s.slug.padEnd(28)} wall=${(s.totalWallMs / 1000).toFixed(1)}s  sumAPI=${(s.totalApiMs / 1000).toFixed(1)}s  total=${(s.totalBytes / 1024).toFixed(1)} KB`
    );
  }
  console.log(
    `Completed ${summaries.length}/${targets.length} aliens in ${(runWallMs / 1000).toFixed(1)}s | Combined WebP size: ${(totalBytes / 1024).toFixed(1)} KB`
  );
  if (failures.length > 0) {
    console.error(`\n✗ ${failures.length} alien(s) failed:`);
    for (const f of failures) {
      console.error(`  • ${f.slug}: ${f.error}`);
    }
  }

  if (opts.contactSheet && summaries.length > 0) {
    const first = summaries[0];
    const backdropCandidate = path.join(ROOT, 'assets', 'backdrops', 'meadow.webp');
    const items = POSE_KEYS.map((poseKey) => {
      const p = first.poses[poseKey];
      const norm = p.cutout?.norm;
      const stats = p.cutout?.stats;
      return {
        label: `${poseKey.toUpperCase()} (${norm?.canvasSize ?? '?'}x${norm?.canvasSize ?? '?'})`,
        sublabel: `${(p.webpBytes / 1024).toFixed(1)} KB | q${norm?.webpQuality ?? '?'} | halo=${stats?.haloPixels ?? 0}px${p.elapsedMs > 0 ? ` | ${(p.elapsedMs / 1000).toFixed(1)}s` : ''}`,
        path: p.webpPath,
        showBaseline: poseKey !== 'closeup',
      };
    });
    buildPilotContactSheet({
      title: `NB3 Pilot: ${first.alienName} (${first.slug}) -- ${MODEL_ID} (${(first.totalBytes / 1024).toFixed(1)} KB total across 6 WebPs)`,
      items,
      outPath: opts.contactSheet,
      backdropPath: fs.existsSync(backdropCandidate) ? backdropCandidate : null,
    });
  }

  if (!opts.noRegistry) {
    emitAlienAssetsRegistry({ assetsRoot: opts.outDir });
  }

  if (failures.length > 0) {
    process.exitCode = 1;
  }
}

if (process.argv[1] === __filename) {
  main().catch((err) => {
    console.error('\n✗ Alien art pipeline failed:', err);
    process.exit(1);
  });
}
