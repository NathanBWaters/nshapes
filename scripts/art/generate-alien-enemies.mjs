#!/usr/bin/env node
/**
 * Nano Banana 3 (`gemini-nano-banana-3`) Alien Enemy 6-State Art & Cutout Pipeline.
 * Generates 6 die-cut papercraft standee WebP assets per alien + emits `alienEnemyAssets.ts`.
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
const ROOT = path.resolve(path.dirname(__filename), '..', '..');
const CWEBP = fs.existsSync('/opt/homebrew/bin/cwebp') ? '/opt/homebrew/bin/cwebp' : 'cwebp';

export const MODEL_ID = 'gemini-nano-banana-3';
export const POSE_KEYS = ['idle', 'closeup', 'hit_light', 'hit_medium', 'hit_heavy', 'defeated'];
const DERIVED_POSES = POSE_KEYS.slice(1);
const INTRO_SCENE_KEYS = ['abduction', 'keys', 'hero'];
const SKILL_REF_DIR = path.join(ROOT, '.agents', 'skills', 'alien-enemy-craft', 'references');

const FALLBACK_REF_PATHS = [
  'media_1797039520809_2b2df88c.jpg', 'media_1797039521139_6f2594c1.jpg', 'media_1797039521322_cbf9a791.jpg',
  'media_1797039521507_d7b83332.jpg', 'media_1797039521599_20b6488d.jpg', 'media_1797039521673_2a9843d1.jpg',
].map((f) => `/Users/nathan/.gemini/antigravity/brain/da1bca4f-894f-4a71-8223-dbc26147b81b/.user_uploaded/${f}`);

const PILOT_ALIEN = {
  slug: 'pilot-brain-bot', alienName: 'Professor Noggins', title: 'Glass-Dome Brain Tinker', world: 2, brainTier: 2, caste: 'Tinker-Mind',
  mechanicVisualCue: 'A cute grumpy pink brain floating inside a sparkling clear glass bell-jar dome atop a chunky pastel mint-steel riveted retro robot torso with a crisp red fabric bowtie and a tiny dial pressure gauge on the belly.',
  weaponShowcase: 'Holding a gleaming glowing blue geometric triangle prism wrench in one stubby robot claw and a brass wooden-handled soup spoon in the other.',
  cardElements: 'A tiny glowing berry-pink circle, electric-blue triangle, and tangerine lightning-bolt emblem pinned onto its chest gauge.',
  cosmeticDrops: [
    { id: 'glass-brain-jar', name: 'Glass Brain Dome', slot: 'hat', origin: 'alien', visualDesc: 'Clear curved glass bell-jar dome with tiny bubbles showing a cute expressive pink brain inside' },
    { id: 'crimson-bowtie', name: 'Dapper Red Bowtie', slot: 'neck', origin: 'human_salvage', visualDesc: 'Chunky matte crimson-red stitched cloth bowtie under the glass collar' },
  ],
  prompts: {
    idle: 'A charming grumpy cute pink brain with dark espresso furrowed brows and rosy cheek blush floating inside a clear glossy glass bell-jar dome mounted on a chunky pastel mint-steel riveted retro robot body with stubby accordion arms, pincher claws, stubby booted feet, a dapper crimson-red bowtie at the collar, and a small pressure gauge on its belly. One claw waves a scavenged wooden kitchen spoon while the other holds a glowing electric-blue triangle prism crystal. Confident mischievous fighting stance facing slightly 3/4 left.',
    closeup: 'Tight expressive head-and-collar close-up sticker portrait of THIS EXACT SAME glass-dome brain robot from the input reference image: zoomed tightly onto the clear glass bell-jar dome, the expressive grumpy cute pink brain face with furrowed brows and rosy blush inside, the riveted steel collar, and the dapper red bowtie. Smug cheeky glare right at the viewer, cleanly cropped with a rounded bust contour and crisp white die-cut paper sticker border.',
    hit_light: 'THIS EXACT SAME glass-dome brain robot from the input reference image reacting to a light annoying poke (1-50 damage): slightly flinching backward, the pink brain inside the glass dome squints one eye shut and narrows the other in indignant irritation with a tiny comical blue sweat drop and a little red bump puff on the glass, gripping its wooden spoon and triangle prism tightly while staying upright in the exact same scale and stance.',
    hit_medium: 'THIS EXACT SAME glass-dome brain robot from the input reference image reacting to a big funny cartoon jolt (50-200 damage): exaggerated comedic recoil! The pink brain bounces slightly upward inside its rattling glass dome with hilariously wide bugging cross-eyes and a wavy gasping O-mouth, comic zig-zag shock lines around the dome, crimson bowtie flipping up, robot arms jolted out wide juggling the wobbling wooden spoon and blue triangle, feet lifting slightly in surprise.',
    hit_heavy: 'THIS EXACT SAME glass-dome brain robot from the input reference image getting hilariously WALLOPED by a mega 200+ damage cartoon strike: peak playful Saturday-morning-cartoon slapstick impact (zero gore)! The robot body leans sharply backward in dramatic cartoon squash-and-stretch, the pink brain inside the vibrating glass dome has giant dizzy spiral eyes, a huge comical jaw-drop with tongue sticking out, cute bright yellow cartoon stars and tiny lightning zaps bursting around the dome (all cleanly inside the white die-cut sticker border!), bowtie spinning askew, wooden spoon popping briefly out of its claw.',
    defeated: 'THIS EXACT SAME glass-dome brain robot from the input reference image comically KO-ed and defeated (cute, playful, zero gore): slumped flat on its round riveted tummy/bottom in a silly knocked-out heap on the ground, glass dome tilted slightly sideways with cute spinning cartoon spiral eyes (@_@) and sleepy tongue sticking out on the dazed pink brain, tiny cute circling yellow stars above the dome, crooked red bowtie, and its wooden spoon and blue triangle resting dropped right beside its limp claws.',
  },
};

const POSE_FALLBACK_CHAIN = {
  idle: ['idle'], closeup: ['closeup', 'idle'],
  hit_light: ['hit_light', 'hit_medium', 'hit_heavy', 'idle'],
  hit_medium: ['hit_medium', 'hit_heavy', 'hit_light', 'idle'],
  hit_heavy: ['hit_heavy', 'hit_medium', 'hit_light', 'idle'],
  defeated: ['defeated', 'hit_heavy', 'hit_medium', 'idle'],
};

const DEFAULT_POSE_DIRECTIVES = {
  closeup: 'POSE — EXPRESSIVE CLOSE-UP PORTRAIT: Tight head-and-shoulders close-up sticker portrait zoomed squarely onto this alien’s face, eyes, brain/dome, and signature headwear/collar cosmetic, giving a cheeky confident expression right at the viewer, finished with a clean curved bottom bust contour inside the crisp white die-cut sticker border.',
  hit_light: 'POSE — LIGHT HIT REACTION (1–50 DAMAGE): Funny rattled/annoyed reaction to a light poke — flinching slightly back, one eye squinted shut and the other wide/grumpy, tiny cartoon sweat drop and small red puff mark, gripping its props tightly while staying upright in the exact same scale and standing posture.',
  hit_medium: 'POSE — MEDIUM HIT REACTION (50–200 DAMAGE): Very funny exaggerated cartoon jolt/shock — eyes hilariously crossed or bugging wide in disbelief, mouth open in a wavy gasp, head/brain/antennae rattling hard with small comic shock lines, props wobbling wildly in its hands, feet lifting slightly off the ground at the exact same character scale.',
  hit_heavy: 'POSE — HEAVY HIT REACTION (200+ DAMAGE): Hilariously extreme playful Saturday-morning-cartoon wallop (ZERO gore, purely funny!) — dramatic cartoon squash-and-recoil bending backward, giant cartoon jaw-drop with tongue poking out or dizzy spiral/X eyes, cute bright yellow cartoon stars and tiny lightning zaps bursting around its rattled head/dome (enclosed cleanly inside the white die-cut border!), props jostling loose from its grip, same character scale.',
  defeated: 'POSE — DEFEATED / KO: Comically knocked-out / defeated slump (cute and funny, ZERO gore!) — slumped flat or flopped on the ground in a silly dizzy heap, classic cartoon spiral dizzy eyes (@_@), tongue sticking out sideways, tiny cute circling yellow stars above its head/dome, headwear tilted crookedly, and its signature weapon/prop dropped resting beside it, same character scale.',
};

function resolveReferenceImages() {
  if (fs.existsSync(SKILL_REF_DIR)) {
    const files = fs.readdirSync(SKILL_REF_DIR).filter((f) => /\.(jpg|jpeg|png|webp)$/i.test(f)).sort().map((f) => path.join(SKILL_REF_DIR, f));
    if (files.length >= 6) return files;
  }
  return FALLBACK_REF_PATHS.filter((p) => fs.existsSync(p));
}

function selectStyleRefsForAlien(alien, allRefs) {
  if (!allRefs.length) return [];
  if (Array.isArray(alien.styleRefs) && alien.styleRefs.length) {
    const resolved = alien.styleRefs.map((name) => {
      const exact = allRefs.find((p) => path.basename(p) === name);
      if (exact) return exact;
      const m = String(name).match(/ref-0?([1-6])\b/i);
      return m ? allRefs[Number(m[1]) - 1] : null;
    }).filter(Boolean);
    if (resolved.length) return resolved;
  }
  if (allRefs.length < 6) return allRefs.slice(0, 3);
  const tier = Number(alien.brainTier ?? alien.world ?? 1);
  const idx = tier <= 1 ? [0, 4, 1] : tier <= 3 ? [1, 5, 0] : tier === 4 ? [2, 1, 5] : [3, 2, 1];
  return idx.map((i) => allRefs[i]);
}

function buildPosePrompt(alien, poseKey, chromaMode) {
  const chromaName = chromaMode === 'magenta' ? 'solid flat bright pure neon magenta (#FF00FF)' : 'solid flat bright pure chroma-key neon green (#00FF00)';
  const baseBio = [
    alien.alienName && `${alien.alienName}${alien.title ? ` (${alien.title})` : ''}`,
    alien.mechanicVisualCue,
    alien.weaponShowcase && `Holding/showcasing: ${alien.weaponShowcase}`,
    alien.cardElements && `TrioEvo card elements: ${alien.cardElements}`,
    alien.cosmeticDrops?.length && `Visibly wearing these cosmetics: ${alien.cosmeticDrops.map((c) => `${c.name}${c.visualDesc ? ` (${c.visualDesc})` : ''}`).join(', ')}`,
  ].filter(Boolean).join('. ');
  const custom = alien.prompts?.[poseKey]?.trim();

  if (poseKey === 'idle') {
    const styleRules = [
      'ART STYLE: Match ONLY the charming 2D storybook papercraft die-cut standee illustration aesthetic of the reference images — warm dark-espresso brown ink outlines (#3A2618), soft matte gouache & colored-pencil shading, subtle glossy specular accents, cute rosy cheek blush strokes, bold readable silhouette.',
      'PURE ALIEN ANATOMY (MANDATORY): Render 100% pure extraterrestrial sci-fi alien anatomy anchored strictly to the reference images — smooth jelly/mochi cyclops & multi-eyed blobs, glass-domed exposed cartoon brains on retro riveted bots, saucer-riding multi-eyed worms, spiky satellite-dish hustlers, bulbous floating coral/crystal psychics, crystalline prism entities, hover-pod mechs, and cosmic energy constructs. Strictly avoid any terrestrial Earth-animal likeness or biological animal anatomy.',
      'DIE-CUT BORDER: Surround the entire character silhouette (and any floating stars/effects) with ONE continuous, crisp, uniform pure-white (#FFFFFF) die-cut paper sticker border (~12px wide), like a freshly cut matte vinyl sticker.',
      `BACKGROUND ISOLATION (MANDATORY): Float the flat front-facing die-cut sticker directly on a 100% uniform, unlit, completely flat ${chromaName} background filling edge-to-edge.`,
      'STRICT NEGATIVES: NO terrestrial Earth animals or biological animal anatomy, NO meadow, NO hills, NO sky, NO grass, NO flowers, NO wooden signs, NO corrugated cardboard pedestal disc, NO folded paper easel tab, NO cast shadow or drop shadow on the background, NO vignette, NO lighting gradient on the background, NO text/letters/numbers/watermarks.',
      'FRAMING: Centered with generous 10% empty solid background margin on all four sides so zero pixels of the white die-cut border touch or clip the canvas edge.',
    ].join(' ');
    return `Create a single isolated full-body 2D papercraft die-cut sticker character standee: ${custom || baseBio}\n\n${styleRules}`;
  }
  return [
    custom || `${DEFAULT_POSE_DIRECTIVES[poseKey]} Character details: ${baseBio}`,
    `CHARACTER CONSISTENCY (CRITICAL): This MUST be the EXACT SAME alien character shown in the input reference image — identical color palette, identical brain/head/dome proportions, identical outfit, identical cosmetics, identical props/weapons, identical warm dark-espresso ink line weight, and identical crisp white die-cut paper sticker border thickness. Keep the EXACT SAME completely flat, unlit ${chromaName} background with ZERO meadow, ZERO cardboard base, ZERO drop shadow, and generous 10% empty margin on all four sides.`,
    'STRICT NEGATIVES: NO meadow diorama, NO cardboard pedestal disc, NO easel tab, NO ground shadow, NO gradient/lighting on the chroma background, NO text/letters/numbers/UI.',
  ].join('\n\n');
}

async function generateRawImage({ prompt, inputRefs, outRawPath, imageSize = '1K', aspectRatio = '1:1' }) {
  fs.mkdirSync(path.dirname(outRawPath), { recursive: true });
  const args = ['image', prompt, '-m', MODEL_ID, '--aspect-ratio', aspectRatio, '--image-size', imageSize, '--output-mime-type', 'image/png', '--out', outRawPath, ...inputRefs.flatMap((r) => ['-i', r])];
  const t0 = Date.now();
  const { stdout, stderr } = await execFileAsync('gemini-api', args, { maxBuffer: 20 * 1024 * 1024, timeout: 180_000 });
  if (!fs.existsSync(outRawPath) || fs.statSync(outRawPath).size === 0) {
    throw new Error(`gemini-api produced no output at ${outRawPath}. stdout=${stdout.trim()} stderr=${stderr.trim()}`);
  }
  return { elapsedMs: Date.now() - t0, rawBytes: fs.statSync(outRawPath).size, stdout: stdout.trim() };
}

class Semaphore {
  constructor(limit) { this.limit = Math.max(1, limit); this.active = 0; this.queue = []; }
  async run(fn) {
    if (this.active >= this.limit) await new Promise((r) => this.queue.push(r));
    this.active++;
    try { return await fn(); } finally { this.active--; this.queue.shift()?.(); }
  }
}

async function generateAndProcessPose({ alien, poseKey, inputRefs, rawPath, webpPath, metricsPath, refMetrics = null, chromaMode = 'green', imageSize = '1K', retries = 2, skipExisting = false, reprocessOnly = false }) {
  const mode = poseKey === 'closeup' ? 'closeup' : 'full';
  const maxBytes = poseKey === 'closeup' ? 35 * 1024 : 45 * 1024;
  const saveMetrics = (cutout) => { if (metricsPath) { fs.mkdirSync(path.dirname(metricsPath), { recursive: true }); fs.writeFileSync(metricsPath, JSON.stringify(cutout, null, 2)); } };

  if (reprocessOnly) {
    if (!fs.existsSync(rawPath)) throw new Error(`--reprocess-only missing raw file: ${rawPath}`);
    const cutout = processStandeeCutout({ inputPath: rawPath, outWebpPath: webpPath, mode, refMetrics: mode === 'full' && poseKey !== 'idle' ? refMetrics : null, maxBytes });
    saveMetrics(cutout);
    return { poseKey, skipped: true, reprocessed: true, webpPath, webpBytes: cutout.norm.webpBytes, elapsedMs: 0, cutout };
  }
  if (skipExisting && fs.existsSync(webpPath) && fs.statSync(webpPath).size > 500) {
    const cutout = fs.existsSync(metricsPath) ? JSON.parse(fs.readFileSync(metricsPath, 'utf8')) : null;
    return { poseKey, skipped: true, webpPath, webpBytes: fs.statSync(webpPath).size, elapsedMs: 0, cutout };
  }

  const prompt = buildPosePrompt(alien, poseKey, chromaMode);
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const gen = await generateRawImage({ prompt, inputRefs, outRawPath: rawPath, imageSize });
      const cutout = processStandeeCutout({ inputPath: rawPath, outWebpPath: webpPath, mode, refMetrics: mode === 'full' && poseKey !== 'idle' ? refMetrics : null, maxBytes });
      if (cutout.key.mode === 'flat' && attempt < retries) throw new Error(`Expected ${chromaMode} chroma background but detected flat RGB(${cutout.key.kr},${cutout.key.kg},${cutout.key.kb}); retrying`);
      if (cutout.stats.touchesRawEdge && attempt < retries) throw new Error('Generated character touched raw canvas edge (clipping risk); retrying');
      saveMetrics(cutout);
      return { poseKey, skipped: false, attempt: attempt + 1, webpPath, webpBytes: cutout.norm.webpBytes, elapsedMs: gen.elapsedMs, cutout };
    } catch (err) {
      lastErr = err;
      const waitMs = Math.min(20_000, 2000 * 2 ** attempt);
      console.warn(`  [${alien.slug}/${poseKey}] attempt ${attempt + 1}/${retries + 1} failed: ${err.message}${attempt < retries ? ` (retrying in ${waitMs}ms)` : ''}`);
      if (attempt < retries) await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  throw lastErr;
}

async function generateAlienAllPoses(ctx) {
  const { alien, allStyleRefs, outDir, rawDir, semaphore, chromaMode = 'green', imageSize = '1K', retries = 2, skipExisting = false, reprocessOnly = false } = ctx;
  const effectiveChroma = alien.chroma ?? chromaMode, slug = alien.slug;
  const alienOutDir = path.join(outDir, slug), alienRawDir = path.join(rawDir, slug);
  fs.mkdirSync(alienOutDir, { recursive: true }); fs.mkdirSync(alienRawDir, { recursive: true });
  const tStart = Date.now();

  if (skipExisting && !reprocessOnly && POSE_KEYS.every((k) => fs.existsSync(path.join(alienOutDir, `${k}.webp`)) && fs.statSync(path.join(alienOutDir, `${k}.webp`)).size > 500)) {
    let totalBytes = 0;
    const poses = Object.fromEntries(POSE_KEYS.map((k) => {
      const fp = path.join(alienOutDir, `${k}.webp`), sz = fs.statSync(fp).size, mp = path.join(alienRawDir, `${k}.metrics.json`);
      totalBytes += sz;
      return [k, { poseKey: k, skipped: true, webpPath: fp, webpBytes: sz, elapsedMs: 0, cutout: fs.existsSync(mp) ? JSON.parse(fs.readFileSync(mp, 'utf8')) : null }];
    }));
    console.log(`  ✓ [${slug}] all 6 WebPs cached (${(totalBytes / 1024).toFixed(1)} KB) — skipped`);
    return { slug, alienName: alien.alienName ?? slug, totalWallMs: Date.now() - tStart, totalApiMs: 0, totalBytes, poses };
  }

  const logPose = (r) => console.log(`  ✓ [${slug}/${r.poseKey}] ${r.reprocessed ? 'reprocessed' : r.skipped ? 'cached' : `${(r.elapsedMs / 1000).toFixed(1)}s`} | ${(r.webpBytes / 1024).toFixed(1)} KB | halo=${r.cutout?.stats?.haloPixels ?? 0}px`);
  const styleRefs = selectStyleRefsForAlien(alien, allStyleRefs);
  const idleRawPath = path.join(alienRawDir, 'idle.png'), idleWebpPath = path.join(alienOutDir, 'idle.webp');
  console.log(`→ [${slug}] Stage 1: ${reprocessOnly ? 'reprocessing' : 'generating'} idle (refs=${styleRefs.length}, chroma=${effectiveChroma})...`);
  const idleRes = await semaphore.run(() => generateAndProcessPose({
    alien, poseKey: 'idle', inputRefs: styleRefs, rawPath: idleRawPath, webpPath: idleWebpPath, metricsPath: path.join(alienRawDir, 'idle.metrics.json'),
    chromaMode: effectiveChroma, imageSize, retries, skipExisting: skipExisting && fs.existsSync(idleRawPath), reprocessOnly,
  }));
  logPose(idleRes);

  const charRef = fs.existsSync(idleRawPath) ? idleRawPath : idleWebpPath;
  console.log(`→ [${slug}] Stage 2: ${reprocessOnly ? 'reprocessing' : 'generating'} 5 derived poses in parallel...`);
  const derived = await Promise.all(DERIVED_POSES.map((poseKey) => semaphore.run(async () => {
    const res = await generateAndProcessPose({
      alien, poseKey, inputRefs: [charRef], rawPath: path.join(alienRawDir, `${poseKey}.png`), webpPath: path.join(alienOutDir, `${poseKey}.webp`),
      metricsPath: path.join(alienRawDir, `${poseKey}.metrics.json`), refMetrics: idleRes.cutout?.norm ?? null, chromaMode: effectiveChroma, imageSize, retries, skipExisting, reprocessOnly,
    });
    logPose(res);
    return res;
  })));

  const results = [idleRes, ...derived];
  return {
    slug, alienName: alien.alienName ?? slug, totalWallMs: Date.now() - tStart,
    totalApiMs: results.reduce((s, r) => s + (r.elapsedMs || 0), 0),
    totalBytes: results.reduce((s, r) => s + (r.webpBytes || 0), 0),
    poses: Object.fromEntries(results.map((r) => [r.poseKey, r])),
  };
}

export function emitAlienAssetsRegistry({
  assetsRoot = path.join(ROOT, 'assets', 'enemies', 'aliens'),
  backdropsRoot = path.join(ROOT, 'assets', 'backdrops'),
  registryPath = path.join(ROOT, 'src', 'components', 'enemies', 'alienEnemyAssets.ts'),
} = {}) {
  const entries = [];
  let completeCount = 0, fallbackPoseCount = 0;
  const nonEmpty = (p) => fs.existsSync(p) && fs.statSync(p).size > 0;
  if (fs.existsSync(assetsRoot)) {
    for (const e of fs.readdirSync(assetsRoot, { withFileTypes: true })) {
      if (!e.isDirectory() || e.name.startsWith('.')) continue;
      const slugDir = path.join(assetsRoot, e.name);
      if (!nonEmpty(path.join(slugDir, 'idle.webp'))) continue;
      let missing = 0;
      const resolved = Object.fromEntries(POSE_KEYS.map((pose) => {
        const chosen = POSE_FALLBACK_CHAIN[pose].find((c) => nonEmpty(path.join(slugDir, `${c}.webp`))) || 'idle';
        if (chosen !== pose) { missing++; fallbackPoseCount++; }
        return [pose, { file: chosen, isFallback: chosen !== pose }];
      }));
      if (!missing) completeCount++;
      entries.push({ slug: e.name, resolved });
    }
  }
  entries.sort((a, b) => a.slug.localeCompare(b.slug));
  const introScenes = INTRO_SCENE_KEYS.filter((k) => nonEmpty(path.join(backdropsRoot, `intro-${k}.webp`)));

  const lines = [
    "import type { ImageSourcePropType } from 'react-native';", '',
    '/**', ' * Auto-generated by `scripts/art/generate-alien-enemies.mjs`.',
    ' * Static Metro `require(...)` map for Nano Banana 3 (`gemini-nano-banana-3`)',
    ' * 6-state die-cut papercraft alien enemy WebP assets and intro diorama plates.', ' *',
    ' * Do not hand-edit — run `node scripts/art/generate-alien-enemies.mjs --emit-registry-only`.', ' */',
    "export type AlienAssetPoseKey = 'idle' | 'closeup' | 'hit_light' | 'hit_medium' | 'hit_heavy' | 'defeated';",
    "export type AlienIntroSceneKey = 'abduction' | 'keys' | 'hero';", '',
    'export interface AlienEnemyAssetSet {',
    ...POSE_KEYS.map((p) => `  readonly ${p}: ImageSourcePropType;`), '}', '',
    entries.length ? 'export const ALIEN_ENEMY_ASSETS: Readonly<Record<string, AlienEnemyAssetSet>> = {' : 'export const ALIEN_ENEMY_ASSETS: Readonly<Record<string, AlienEnemyAssetSet>> = {};',
    ...entries.flatMap(({ slug, resolved }) => [
      `  ${/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(slug) ? slug : `'${slug}'`}: {`,
      ...POSE_KEYS.map((p) => `    ${p}: require('../../../assets/enemies/aliens/${slug}/${resolved[p].file}.webp') as ImageSourcePropType,${resolved[p].isFallback ? ` // pending NB3 ${p}.webp (reuses ${resolved[p].file}.webp)` : ''}`),
      '  },',
    ]),
    ...(entries.length ? ['};'] : []), '',
    'export const ALIEN_ENEMY_ASSET_SLUGS: readonly string[] = Object.keys(ALIEN_ENEMY_ASSETS);', '',
    introScenes.length ? 'export const ALIEN_INTRO_SCENE_ASSETS: Readonly<Partial<Record<AlienIntroSceneKey, ImageSourcePropType>>> = {' : 'export const ALIEN_INTRO_SCENE_ASSETS: Readonly<Partial<Record<AlienIntroSceneKey, ImageSourcePropType>>> = {};',
    ...introScenes.map((s) => `  ${s}: require('../../../assets/backdrops/intro-${s}.webp') as ImageSourcePropType,`),
    ...(introScenes.length ? ['};'] : []), '',
    'export function hasAlienEnemyAssets(slug: string): boolean {', '  return Object.prototype.hasOwnProperty.call(ALIEN_ENEMY_ASSETS, slug);', '}', '',
    'export function getAlienEnemyAssets(slug: string): AlienEnemyAssetSet | null {', '  return hasAlienEnemyAssets(slug) ? ALIEN_ENEMY_ASSETS[slug] : null;', '}', '',
  ];
  fs.mkdirSync(path.dirname(registryPath), { recursive: true });
  fs.writeFileSync(registryPath, lines.join('\n'), 'utf8');
  console.log(`✓ Emitted ${path.relative(ROOT, registryPath)} (${entries.length} aliens [${completeCount} full 6/6, ${fallbackPoseCount} fallback pose(s)], ${introScenes.length} intro scene(s))`);
  return entries.map((e) => e.slug);
}

async function generateIntroScenes({ manifestRaw, allStyleRefs, backdropsRoot = path.join(ROOT, 'assets', 'backdrops'), rawDir, semaphore, skipExisting = false, retries = 2 }) {
  const scenes = Array.isArray(manifestRaw?.introScenes) ? manifestRaw.introScenes : [];
  if (!scenes.length) { console.log('No introScenes defined in manifest.'); return []; }
  const styleRefs = allStyleRefs.length >= 2 ? [allStyleRefs[0], allStyleRefs[1], allStyleRefs[4]].filter(Boolean) : allStyleRefs.slice(0, 2);
  const introRawDir = path.join(rawDir, '_intro_scenes');
  fs.mkdirSync(backdropsRoot, { recursive: true }); fs.mkdirSync(introRawDir, { recursive: true });

  return Promise.all(scenes.map((sc) => semaphore.run(async () => {
    const key = sc.scene || `beat-${sc.beatIndex}`, outWebp = path.join(backdropsRoot, `intro-${key}.webp`), rawPng = path.join(introRawDir, `intro-${key}.png`);
    if (skipExisting && fs.existsSync(outWebp) && fs.statSync(outWebp).size > 2000) {
      const sz = fs.statSync(outWebp).size;
      console.log(`  ✓ [intro/${key}] cached (${(sz / 1024).toFixed(1)} KB)`);
      return { key, outWebp, bytes: sz, elapsedMs: 0, skipped: true };
    }
    const prompt = `${sc.visualPrompt}\n\nART STYLE: Match the warm handcrafted layered storybook papercraft diorama aesthetic of the reference images — cut pastel construction paper hills, corrugated cardboard theater craft details, warm dark-espresso ink outlines (#3A2618), playful storybook lighting, charming cartoon energy.\n\nSTRICT NEGATIVES: ZERO text, ZERO speech bubbles, ZERO letters, ZERO numbers, ZERO watermarks, ZERO UI frames or borders, full-bleed edge-to-edge 16:9 widescreen diorama illustration.`;
    let lastErr = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const gen = await generateRawImage({ prompt, inputRefs: styleRefs, outRawPath: rawPng, imageSize: '1K', aspectRatio: '16:9' });
        const tmpResized = path.join(introRawDir, `intro-${key}-960.png`);
        execFileSync('python3', ['-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").resize((960, 540), Image.LANCZOS).save(sys.argv[2], "PNG")', rawPng, tmpResized], { stdio: 'pipe' });
        let finalBytes = 0;
        for (const q of [88, 82, 76, 70]) {
          execFileSync(CWEBP, ['-quiet', '-q', String(q), '-m', '6', '-sharp_yuv', tmpResized, '-o', outWebp], { stdio: 'pipe' });
          if ((finalBytes = fs.statSync(outWebp).size) <= 105 * 1024) break;
        }
        fs.rmSync(tmpResized, { force: true });
        console.log(`  ✓ [intro/${key}] ${(gen.elapsedMs / 1000).toFixed(1)}s | 960x540 | ${(finalBytes / 1024).toFixed(1)} KB`);
        return { key, outWebp, bytes: finalBytes, elapsedMs: gen.elapsedMs, skipped: false };
      } catch (err) {
        lastErr = err;
        if (attempt < retries) await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
    throw lastErr;
  })));
}

function parseArgs(argv) {
  const opts = {
    manifest: path.join(ROOT, 'docs', 'alien-roster-manifest.json'), outDir: path.join(ROOT, 'assets', 'enemies', 'aliens'),
    rawDir: path.join(os.tmpdir(), 'trioevo-alien-raw'), slugs: [], range: null, concurrency: 5,
    skipExisting: false, chroma: 'green', imageSize: '1K', retries: 2, pilot: false,
    contactSheet: null, emitRegistryOnly: false, noRegistry: false, reprocessOnly: false, introScenesOnly: false, withIntroScenes: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = argv[i + 1];
    if (a === '--manifest' && v) { opts.manifest = path.resolve(v); i++; }
    else if (a === '--out-dir' && v) { opts.outDir = path.resolve(v); i++; }
    else if (a === '--raw-dir' && v) { opts.rawDir = path.resolve(v); i++; }
    else if (a === '--slug' && v) { opts.slugs.push(...v.split(',').map((s) => s.trim()).filter(Boolean)); i++; }
    else if (a === '--range' && v) { opts.range = v; i++; }
    else if (a === '--concurrency' && v) { opts.concurrency = Math.max(1, Number(v) || 4); i++; }
    else if (a === '--chroma' && v) { opts.chroma = v; i++; }
    else if (a === '--image-size' && v) { opts.imageSize = v; i++; }
    else if (a === '--retries' && v) { opts.retries = Math.max(0, Number(v) || 0); i++; }
    else if (a === '--contact-sheet' && v) { opts.contactSheet = path.resolve(v); i++; }
    else if (a === '--skip-existing') opts.skipExisting = true;
    else if (a === '--reprocess-only') opts.reprocessOnly = true;
    else if (a === '--intro-scenes-only') opts.introScenesOnly = true;
    else if (a === '--with-intro-scenes') opts.withIntroScenes = true;
    else if (a === '--pilot') opts.pilot = true;
    else if (a === '--emit-registry-only') opts.emitRegistryOnly = true;
    else if (a === '--no-registry') opts.noRegistry = true;
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node scripts/art/generate-alien-enemies.mjs [--manifest <p>] [--out-dir <p>] [--raw-dir <p>] [--slug a,b] [--range s:e] [--concurrency N] [--skip-existing] [--reprocess-only] [--intro-scenes-only] [--with-intro-scenes] [--chroma green|magenta] [--image-size 512|1K|2K] [--retries N] [--pilot] [--contact-sheet <p>] [--emit-registry-only] [--no-registry]');
      process.exit(0);
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.emitRegistryOnly) { emitAlienAssetsRegistry({ assetsRoot: opts.outDir }); return; }

  let targets, manifestRaw = null;
  if (opts.pilot) {
    targets = [PILOT_ALIEN];
    if (opts.outDir === path.join(ROOT, 'assets', 'enemies', 'aliens')) opts.outDir = path.join(os.tmpdir(), 'trioevo-alien-pilot-out');
    opts.noRegistry = true;
  } else {
    if (!fs.existsSync(opts.manifest)) throw new Error(`Manifest not found: ${opts.manifest}`);
    manifestRaw = JSON.parse(fs.readFileSync(opts.manifest, 'utf8'));
    const list = Array.isArray(manifestRaw) ? manifestRaw : manifestRaw.enemies ?? manifestRaw.roster ?? manifestRaw.aliens ?? manifestRaw.items;
    if (!Array.isArray(list)) throw new Error(`Unsupported manifest structure in ${opts.manifest}`);
    if (opts.introScenesOnly) {
      const allStyleRefs = resolveReferenceImages();
      console.log(`=== Generating ${manifestRaw?.introScenes?.length ?? 0} NB3 Intro Diorama Scenes (${MODEL_ID}) ===`);
      await generateIntroScenes({ manifestRaw, allStyleRefs, rawDir: opts.rawDir, semaphore: new Semaphore(opts.concurrency), skipExisting: opts.skipExisting, retries: opts.retries });
      if (!opts.noRegistry) emitAlienAssetsRegistry({ assetsRoot: opts.outDir });
      return;
    }
    targets = list;
    if (opts.slugs.length) {
      const want = new Set(opts.slugs);
      targets = targets.filter((e) => want.has(e.slug));
      const missing = opts.slugs.filter((s) => !targets.some((e) => e.slug === s));
      if (missing.length) throw new Error(`Slug(s) not found in manifest: ${missing.join(', ')}`);
    }
    if (opts.range) {
      const [sStr, eStr] = opts.range.split(':'), start = Number(sStr || 0), end = eStr ? Number(eStr) : targets.length;
      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || end < start) throw new Error(`Invalid --range "${opts.range}" (expected start:end, e.g. 0:15)`);
      targets = targets.slice(start, end);
    }
  }
  if (!targets.length) { console.log('No matching aliens to generate.'); return; }

  const allStyleRefs = resolveReferenceImages(), semaphore = new Semaphore(opts.concurrency), tRun = Date.now();
  console.log(`=== Nano Banana 3 (${MODEL_ID}) Alien Enemy Pipeline ===\nTargets: ${targets.length} alien(s) × 6 poses = ${targets.length * 6} assets\nConcurrency: ${opts.concurrency} | Size: ${opts.imageSize} | Chroma: ${opts.chroma} | Refs: ${allStyleRefs.length}\nOut: ${opts.outDir}\n`);

  const settled = await Promise.allSettled(targets.map((alien) => generateAlienAllPoses({ alien, allStyleRefs, outDir: opts.outDir, rawDir: opts.rawDir, semaphore, chromaMode: opts.chroma, imageSize: opts.imageSize, retries: opts.retries, skipExisting: opts.skipExisting, reprocessOnly: opts.reprocessOnly })));
  const summaries = [], failures = [];
  settled.forEach((r, i) => (r.status === 'fulfilled' ? summaries.push(r.value) : failures.push({ slug: targets[i].slug, error: r.reason?.message || String(r.reason) })));

  if (opts.withIntroScenes && manifestRaw) {
    console.log('\n=== Generating NB3 Intro Diorama Scenes ===');
    await generateIntroScenes({ manifestRaw, allStyleRefs, rawDir: opts.rawDir, semaphore, skipExisting: opts.skipExisting, retries: opts.retries });
  }

  const totalBytes = summaries.reduce((s, a) => s + a.totalBytes, 0);
  console.log('\n=== BATCH SUMMARY ===');
  for (const s of summaries) console.log(`  ${s.slug.padEnd(28)} wall=${(s.totalWallMs / 1000).toFixed(1)}s  sumAPI=${(s.totalApiMs / 1000).toFixed(1)}s  total=${(s.totalBytes / 1024).toFixed(1)} KB`);
  console.log(`Completed ${summaries.length}/${targets.length} aliens in ${((Date.now() - tRun) / 1000).toFixed(1)}s | Combined WebP size: ${(totalBytes / 1024).toFixed(1)} KB`);
  if (failures.length) { console.error(`\n✗ ${failures.length} alien(s) failed:`); failures.forEach((f) => console.error(`  • ${f.slug}: ${f.error}`)); }

  if (opts.contactSheet && summaries.length) {
    const first = summaries[0], bg = path.join(ROOT, 'assets', 'backdrops', 'meadow.webp');
    buildPilotContactSheet({
      title: `NB3 Pilot: ${first.alienName} (${first.slug}) -- ${MODEL_ID} (${(first.totalBytes / 1024).toFixed(1)} KB total across 6 WebPs)`,
      items: POSE_KEYS.map((k) => {
        const p = first.poses[k], n = p.cutout?.norm, st = p.cutout?.stats;
        return { label: `${k.toUpperCase()} (${n?.canvasSize ?? '?'}x${n?.canvasSize ?? '?'})`, sublabel: `${(p.webpBytes / 1024).toFixed(1)} KB | q${n?.webpQuality ?? '?'} | halo=${st?.haloPixels ?? 0}px${p.elapsedMs > 0 ? ` | ${(p.elapsedMs / 1000).toFixed(1)}s` : ''}`, path: p.webpPath, showBaseline: k !== 'closeup' };
      }),
      outPath: opts.contactSheet, backdropPath: fs.existsSync(bg) ? bg : null,
    });
  }
  if (!opts.noRegistry) emitAlienAssetsRegistry({ assetsRoot: opts.outDir });
  if (failures.length) process.exitCode = 1;
}

if (process.argv[1] === __filename) main().catch((err) => { console.error('\n✗ Alien art pipeline failed:', err); process.exit(1); });
