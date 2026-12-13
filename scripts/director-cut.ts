#!/usr/bin/env npx tsx
/**
 * One-Shot Local & Container CLI for TrioEvo Director's Cut (`scripts/director-cut.ts`).
 * Runs the 5-stage pipeline: Match Intelligence -> Gemini Director -> TTS -> Synth Audio -> 1080×1920 Remotion MP4.
 */
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { loadLocalEnv } from './lib/loadEnv';
import { classifyGameId, fetchGameFromPostHogById } from './lib/fetchGameById';
import {
  DIRECTOR_VIDEO_HEIGHT,
  DIRECTOR_VIDEO_WIDTH,
  normalizeDirectorDuration,
  normalizeDirectorFps,
  type DirectorDurationSec,
  type DirectorJobStage,
  type DirectorRecordedMeta,
  type DirectorRenderRequest,
} from '../src/director/protocol';
import type { DirectorRenderProps } from '../src/director/storyboardSchema';
import { analyzeMatchForDirector } from '../src/director/matchAnalyzer';
import { generateDirectorStoryboard } from '../src/director/geminiDirector';
import { synthesizeDirectorVoice } from '../src/director/geminiVoice';
import { synthesizeTrioEvoMusicAndSfx } from '../src/director/audioSynth';
import type { SocialReplayResponse } from '../src/social/protocol';

export const DIRECTOR_PROGRESS_PREFIX = 'DIRECTOR_PROGRESS:';
const DEFAULT_SOCIAL_API_BASE = 'https://api.trioevo.com';
const REPO_ROOT = path.resolve(__dirname, '..');

export interface DirectorCliArgs {
  input: string | null;
  inputJsonPath: string | null;
  durationSec: DirectorDurationSec;
  fps: 30 | 60;
  fpsExplicit: boolean;
  outPath: string | null;
  offline: boolean;
  progressJson: boolean;
  forceBundle: boolean;
  apiBaseUrl: string;
  help: boolean;
}

export interface DirectorProgressEvent {
  status: DirectorJobStage;
  progress: number;
  stageLabel: string;
  actualDurationMs?: number;
}

export interface DirectorPipelineResult {
  outPath: string;
  bytes: number;
  durationSec: DirectorDurationSec;
  actualDurationSec: number;
  fps: 30 | 60;
  width: number;
  height: number;
  renderMs: number;
  generatedByAi: boolean;
  voicedByAi: boolean;
}

interface RemotionComp { id: string; width: number; height: number; fps: number; durationInFrames: number; }
interface RemotionBundlerModule {
  bundle: (o: { entryPoint: string; outDir?: string | null; rootDir?: string | null; webpackOverride?: (c: Record<string, unknown>) => Record<string, unknown>; onProgress?: (pct: number) => void }) => Promise<string>;
}
interface RemotionRendererModule {
  selectComposition: (o: { serveUrl: string; id: string; inputProps?: Record<string, unknown>; browserExecutable?: string | null; chromeMode?: 'headless-shell' | 'chrome-for-testing'; chromiumOptions?: Record<string, unknown> }) => Promise<RemotionComp>;
  renderMedia: (o: { composition: RemotionComp; serveUrl: string; codec: 'h264'; pixelFormat: 'yuv420p'; audioCodec: 'aac'; audioBitrate: string; colorSpace?: 'bt709'; outputLocation: string; inputProps?: Record<string, unknown>; overwrite?: boolean; browserExecutable?: string | null; chromeMode?: 'headless-shell' | 'chrome-for-testing'; chromiumOptions?: Record<string, unknown>; onProgress?: (p: { progress: number; renderedFrames: number; encodedFrames: number; stitchStage: 'encoding' | 'muxing' }) => void }) => Promise<unknown>;
}

export function parseDirectorCliArgs(argv: string[]): DirectorCliArgs {
  const res: DirectorCliArgs = {
    input: null, inputJsonPath: null, durationSec: 60,
    fps: normalizeDirectorFps(undefined, process.env.CLIP_RENDER_MODE === 'cloudflare' ? 'cloudflare' : 'local'),
    fpsExplicit: false, outPath: null, offline: false, progressJson: false, forceBundle: false,
    apiBaseUrl: process.env.TRIOEVO_API_BASE_URL || DEFAULT_SOCIAL_API_BASE, help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const eq = arg.indexOf('=');
    const flag = eq >= 0 ? arg.slice(0, eq) : arg;
    const val = () => (eq >= 0 ? arg.slice(eq + 1) : argv[++i]);
    if (flag === '--help' || flag === '-h') res.help = true;
    else if (flag === '--offline') res.offline = true;
    else if (flag === '--progress-json') res.progressJson = true;
    else if (flag === '--force-bundle') res.forceBundle = true;
    else if (flag === '--duration' || flag === '-d') res.durationSec = normalizeDirectorDuration(val());
    else if (flag === '--fps') { res.fps = normalizeDirectorFps(val(), 'local'); res.fpsExplicit = true; }
    else if (flag === '--out' || flag === '-o') res.outPath = val() || null;
    else if (flag === '--input-json') res.inputJsonPath = val() || null;
    else if (flag === '--api-base') res.apiBaseUrl = val() || res.apiBaseUrl;
    else if (!arg.startsWith('-') && !res.input) res.input = arg;
  }
  res.apiBaseUrl = res.apiBaseUrl.replace(/\/+$/, '');
  return res;
}

/** Extract a canonical TrioEvo replay ID from a share URL (`/r/<ID>`), API URL, or raw replay code. */
export function extractReplayIdFromInput(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  const urlMatch = /\/(?:r|social\/replay)\/([A-Za-z0-9_-]{5,16})(?:[/?#]|$)/i.exec(trimmed);
  if (urlMatch) return urlMatch[1].toUpperCase();
  try {
    const param = new URL(trimmed).searchParams.get('replay')?.trim();
    if (param && /^[A-Za-z0-9_-]{5,16}$/.test(param)) return param.toUpperCase();
  } catch { /* not a URL */ }
  return /^[A-Za-z0-9]{5,12}$/.test(trimmed) ? trimmed.toUpperCase() : null;
}

/** Normalize either a `SocialReplayResponse` or a `DirectorRenderRequest` JSON blob into a `DirectorRenderRequest`. */
export function coerceToDirectorRequest(
  raw: Record<string, unknown>,
  overrides: { durationSec?: DirectorDurationSec; fps?: 30 | 60; fpsExplicit?: boolean; offline?: boolean } = {},
): DirectorRenderRequest {
  const replayBundle = raw.replayBundle as DirectorRenderRequest['replayBundle'] | undefined;
  if (!replayBundle?.recordingJson || !replayBundle?.saveSnapshotJson) {
    throw new Error('Input JSON is missing `replayBundle.recordingJson` or `replayBundle.saveSnapshotJson`.');
  }
  const social = raw as Partial<SocialReplayResponse> & {
    stars?: number; won?: boolean; wardrobe?: DirectorRenderRequest['wardrobe'];
    recordedMeta?: DirectorRecordedMeta | null; durationSec?: DirectorDurationSec; fps?: 30 | 60; offlineFallback?: boolean;
  };
  return {
    replayBundle,
    replayId: typeof social.replayId === 'string' ? social.replayId : null,
    displayName: typeof social.displayName === 'string' ? social.displayName : undefined,
    mode: social.mode === 'summit' ? 'summit' : social.mode === 'adventure' ? 'adventure' : undefined,
    stars: typeof social.stars === 'number' ? social.stars : social.stats?.stars,
    won: typeof social.won === 'boolean' ? social.won : social.stats?.victory,
    stats: social.stats,
    build: social.build,
    wardrobe: social.wardrobe ?? social.appearance?.wardrobe ?? null,
    durationSec: overrides.durationSec ?? normalizeDirectorDuration(social.durationSec ?? 60),
    fps: overrides.fpsExplicit ? overrides.fps : social.fps ?? overrides.fps,
    recordedMeta: social.recordedMeta ?? null,
    offlineFallback: Boolean(overrides.offline || social.offlineFallback),
  };
}

/** Resolve a CLI input argument (local JSON path, PostHog ID, share URL, or replay code) into a `DirectorRenderRequest`. */
export async function resolveDirectorInput(
  args: Pick<DirectorCliArgs, 'input' | 'inputJsonPath' | 'durationSec' | 'fps' | 'fpsExplicit' | 'offline' | 'apiBaseUrl'>,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<DirectorRenderRequest> {
  const overrides = { durationSec: args.durationSec, fps: args.fps, fpsExplicit: args.fpsExplicit, offline: args.offline };
  const localPath = args.inputJsonPath || args.input;
  if (localPath && fs.existsSync(localPath) && fs.statSync(localPath).isFile()) {
    return coerceToDirectorRequest(JSON.parse(fs.readFileSync(localPath, 'utf8')), overrides);
  }
  if (!args.input) {
    throw new Error('Missing replay input. Provide a Game ID (fight_id), replayId, https://trioevo.com/r/<id>, PostHog UUID, or path to a replay JSON file.');
  }

  const classified = classifyGameId(args.input);
  if (classified && (classified.kind === 'fight_id' || classified.kind === 'posthog_uuid')) {
    const fetched = await fetchGameFromPostHogById(classified.id, classified.kind, {
      durationSec: args.durationSec, fps: args.fpsExplicit ? args.fps : undefined, offline: args.offline, fetchImpl,
    });
    return {
      ...fetched.request,
      durationSec: args.durationSec,
      fps: args.fpsExplicit ? args.fps : (fetched.request.fps ?? args.fps),
      offlineFallback: Boolean(args.offline || fetched.request.offlineFallback),
    };
  }

  const replayId = extractReplayIdFromInput(args.input);
  if (!replayId) throw new Error(`Could not find file "${args.input}" or extract a TrioEvo Game ID or replay ID from it.`);
  const fetchUrl = `${args.apiBaseUrl}/social/replay/${encodeURIComponent(replayId)}`;
  const res = await fetchImpl(fetchUrl, { method: 'GET' });
  if (!res.ok) throw new Error(`Failed to fetch replay ${replayId} from ${fetchUrl} (${res.status}): ${(await res.text().catch(() => '')).slice(0, 160)}`);
  return coerceToDirectorRequest((await res.json()) as Record<string, unknown>, overrides);
}

function newestMtimeMs(targetPath: string): number {
  if (!fs.existsSync(targetPath)) return 0;
  const stat = fs.statSync(targetPath);
  if (!stat.isDirectory()) return stat.mtimeMs;
  let newest = stat.mtimeMs;
  for (const e of fs.readdirSync(targetPath, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'build' || e.name === '.DS_Store') continue;
    newest = Math.max(newest, newestMtimeMs(path.join(targetPath, e.name)));
  }
  return newest;
}

/** Check whether pre-built `remotion/build` exists and is newer than `remotion/src` + config. */
export function isRemotionBundleFresh(remotionDir: string, buildDir: string): boolean {
  const indexHtml = path.join(buildDir, 'index.html');
  if (!fs.existsSync(indexHtml)) return false;
  const srcDir = path.join(remotionDir, 'src');
  if (!fs.existsSync(srcDir)) return true;
  return fs.statSync(indexHtml).mtimeMs >= Math.max(newestMtimeMs(srcDir), newestMtimeMs(path.join(remotionDir, 'remotion.config.ts')));
}

function createRemotionWebpackOverride(remotionDir: string) {
  const repoRoot = path.resolve(remotionDir, '..');
  const assetsIconsRoot = path.resolve(repoRoot, 'assets', 'icons');
  const emptyShim = path.resolve(remotionDir, 'src', 'shims', 'empty.ts');
  const shimmed = ['react-native-mmkv', 'react-native-reanimated', 'react-native-svg', 'expo-haptics', 'expo-av', 'expo-audio', 'expo-file-system'];
  return (cfg: Record<string, unknown>): Record<string, unknown> => {
    const mod = (cfg.module ?? {}) as { rules?: unknown[] };
    const resolve = (cfg.resolve ?? {}) as { alias?: Record<string, unknown> };
    const patchedRules = (Array.isArray(mod.rules) ? mod.rules : []).map((rule) => {
      if (rule && typeof rule === 'object' && 'test' in rule && (rule as { test?: unknown }).test instanceof RegExp && (rule as { test: RegExp }).test.test('icon.svg')) {
        const r = rule as Record<string, unknown> & { exclude?: unknown };
        return { ...r, exclude: r.exclude ? (Array.isArray(r.exclude) ? [...r.exclude, assetsIconsRoot] : [r.exclude, assetsIconsRoot]) : assetsIconsRoot };
      }
      return rule;
    });
    return {
      ...cfg,
      resolve: {
        ...resolve,
        extensions: ['.web.tsx', '.web.ts', '.tsx', '.ts', '.web.js', '.js', '.json'],
        alias: { ...(resolve.alias ?? {}), '@': path.resolve(repoRoot, 'src'), 'react-native$': 'react-native-web', ...Object.fromEntries(shimmed.map(k => [k, emptyShim])) },
      },
      module: { ...mod, rules: [...patchedRules, { test: /\.svg$/i, include: [assetsIconsRoot], type: 'asset/source' }, { test: /\.(webp|png|jpe?g)$/i, type: 'asset/resource' }] },
    };
  };
}

function detectInstalledChromiumExecutable(): { browserExecutable?: string; chromeMode?: 'chrome-for-testing' } {
  const toCfg = (execPath: string) => ({
    browserExecutable: execPath,
    chromeMode: execPath.toLowerCase().includes('headless') ? undefined : ('chrome-for-testing' as const),
  });
  const fromEnv = process.env.REMOTION_BROWSER_EXECUTABLE?.trim() || process.env.CHROME_PATH?.trim();
  if (fromEnv && fs.existsSync(fromEnv)) return toCfg(fromEnv);
  const rootRequire = createRequire(path.join(REPO_ROOT, 'package.json'));
  for (const modName of ['playwright', '@playwright/test']) {
    try {
      const execPath = (rootRequire(modName) as { chromium?: { executablePath?: () => string } })?.chromium?.executablePath?.();
      if (execPath && fs.existsSync(execPath)) return toCfg(execPath);
    } catch { /* try next */ }
  }
  return {};
}

async function startLocalAudioAssetServer(audioDir: string): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const cors = { 'Access-Control-Allow-Origin': '*' };
  const server = http.createServer((req, res) => {
    const safeFile = path.basename(decodeURIComponent(new URL(req.url || '/', 'http://127.0.0.1').pathname));
    const fullPath = path.join(audioDir, safeFile);
    if (!safeFile || !fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
      res.writeHead(404, cors); res.end('Not found'); return;
    }
    const total = fs.statSync(fullPath).size;
    if (req.headers.range) {
      const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range);
      const start = m?.[1] ? Number.parseInt(m[1], 10) : 0;
      const end = m?.[2] ? Math.min(total - 1, Number.parseInt(m[2], 10)) : total - 1;
      if (start >= total || start > end) { res.writeHead(416, { ...cors, 'Content-Range': `bytes */${total}` }); res.end(); return; }
      res.writeHead(206, { ...cors, 'Content-Type': 'audio/wav', 'Content-Range': `bytes ${start}-${end}/${total}`, 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1) });
      fs.createReadStream(fullPath, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, { ...cors, 'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes', 'Content-Length': String(total) });
    fs.createReadStream(fullPath).pipe(res);
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => resolve()); });
  const addr = server.address();
  return {
    baseUrl: `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`,
    close: () => new Promise<void>(r => server.close(() => r())),
  };
}

/** Run the complete 5-stage TrioEvo Director's Cut pipeline and write a faststart MP4. */
export async function runDirectorCutPipeline(
  request: DirectorRenderRequest,
  options: { outPath?: string | null; durationSec?: DirectorDurationSec; fps?: 30 | 60; offline?: boolean; forceBundle?: boolean; onProgress?: (evt: DirectorProgressEvent) => void; log?: (line: string) => void } = {},
): Promise<DirectorPipelineResult> {
  const startedAt = Date.now();
  const durationSec = normalizeDirectorDuration(options.durationSec ?? request.durationSec ?? 60);
  const fps = normalizeDirectorFps(options.fps ?? request.fps, process.env.CLIP_RENDER_MODE === 'cloudflare' ? 'cloudflare' : 'local');
  const offline = Boolean(options.offline || request.offlineFallback);
  const log = options.log ?? ((msg: string) => console.log(msg));
  const emit = (evt: DirectorProgressEvent) => options.onProgress?.(evt);

  log('[1/5] Analyzing fight (Stockfish counterfactual eval)...');
  emit({ status: 'analyzing', progress: 0.08, stageLabel: 'Analyzing moves…' });
  const dossier = analyzeMatchForDirector({ ...request, durationSec, fps, offlineFallback: offline });

  log("[2/5] Writing Director's Cut script (Gemini)...");
  emit({ status: 'scripting', progress: 0.22, stageLabel: 'Writing breakdown…' });
  const rawStoryboard = await generateDirectorStoryboard(dossier, { durationSec, fps, offlineFallback: offline });

  const tmpAudioDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trioevo-director-audio-'));
  let audioServer: { baseUrl: string; close: () => Promise<void> } | null = null;
  try {
    log('[3/5] Recording Hype Analyst narrator (Gemini 3.8 TTS)...');
    emit({ status: 'voicing', progress: 0.38, stageLabel: 'Recording narrator…' });
    const voicedStoryboard = await synthesizeDirectorVoice(rawStoryboard, { offlineFallback: offline, outDir: tmpAudioDir, outputMode: 'filePath' });

    log('[4/5] Synthesizing TrioEvo music & SFX stems...');
    emit({ status: 'mixing', progress: 0.52, stageLabel: 'Mixing soundtrack…' });
    const audioStems = await synthesizeTrioEvoMusicAndSfx(dossier, voicedStoryboard, { outDir: tmpAudioDir, outputMode: 'filePath' });

    audioServer = await startLocalAudioAssetServer(tmpAudioDir);
    const toAudioUrl = (src?: string) => !src ? undefined : /^(?:data:|https?:\/\/)/.test(src) ? src : `${audioServer!.baseUrl}/${encodeURIComponent(path.basename(src))}`;
    const storyboardForRender = { ...voicedStoryboard, scenes: voicedStoryboard.scenes.map(s => ({ ...s, voiceAudioSrc: toAudioUrl(s.voiceAudioSrc) })) };
    const renderProps: DirectorRenderProps = { dossier, storyboard: storyboardForRender, musicAudioSrc: toAudioUrl(audioStems.musicAudioSrc), sfxAudioSrc: toAudioUrl(audioStems.sfxAudioSrc) };
    const totalMs = Math.round(storyboardForRender.totalDurationSec * 1000);

    log('[5/5] Bundling & rendering 1080×1920 Remotion video...');
    emit({ status: 'rendering', progress: 0.58, stageLabel: 'Bundling studio…', actualDurationMs: totalMs });

    const remotionDir = path.join(REPO_ROOT, 'remotion');
    const buildDir = path.join(remotionDir, 'build');
    const pkgJsonPath = path.join(remotionDir, 'package.json');
    if (!fs.existsSync(pkgJsonPath)) throw new Error(`Remotion workspace not found at ${remotionDir}.`);
    const remotionRequire = createRequire(pkgJsonPath);
    const bundler = remotionRequire('@remotion/bundler') as RemotionBundlerModule;
    const renderer = remotionRequire('@remotion/renderer') as RemotionRendererModule;

    let serveUrl = buildDir;
    if (options.forceBundle || !isRemotionBundleFresh(remotionDir, buildDir)) {
      serveUrl = await bundler.bundle({
        entryPoint: path.join(remotionDir, 'src', 'index.ts'), outDir: buildDir, rootDir: remotionDir,
        webpackOverride: createRemotionWebpackOverride(remotionDir),
        onProgress: pct => emit({ status: 'rendering', progress: 0.58 + (Math.max(0, Math.min(100, pct)) / 100) * 0.06, stageLabel: `Bundling ${Math.round(pct)}%…` }),
      });
    }

    const browserConfig = detectInstalledChromiumExecutable();
    const chromiumOptions: Record<string, unknown> = process.platform === 'linux' ? { gl: 'swangle', enableMultiProcessOnLinux: true } : {};
    const inputProps = renderProps as unknown as Record<string, unknown>;
    const composition = await renderer.selectComposition({ serveUrl, id: 'DirectorCut', inputProps, ...browserConfig, chromiumOptions });

    const safeReplayId = (dossier.replayId || request.replayId || 'run').replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
    const resolvedOut = path.resolve(options.outPath || path.join(REPO_ROOT, 'motion-out', 'directors-cut', `${safeReplayId}-${durationSec}s.mp4`));
    fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });

    let lastLoggedPct = -1;
    await renderer.renderMedia({
      composition, serveUrl, codec: 'h264', pixelFormat: 'yuv420p', audioCodec: 'aac', audioBitrate: '192k', colorSpace: 'bt709',
      outputLocation: resolvedOut, inputProps, overwrite: true, ...browserConfig, chromiumOptions,
      onProgress: ({ progress, stitchStage }) => {
        const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
        const stageLabel = stitchStage === 'muxing' ? 'Muxing audio & video…' : `Rendering ${pct}%…`;
        emit({ status: 'rendering', progress: 0.64 + Math.max(0, Math.min(1, progress)) * 0.34, stageLabel, actualDurationMs: totalMs });
        if (pct >= lastLoggedPct + 5 || pct === 100) { lastLoggedPct = pct; log(`  [Remotion] ${stageLabel} (${pct}%)`); }
      },
    });

    const stat = fs.statSync(resolvedOut);
    emit({ status: 'done', progress: 1, stageLabel: "Director's Cut ready!", actualDurationMs: totalMs });
    return {
      outPath: resolvedOut, bytes: stat.size, durationSec, actualDurationSec: storyboardForRender.totalDurationSec,
      fps: composition.fps === 60 ? 60 : 30, width: composition.width || DIRECTOR_VIDEO_WIDTH, height: composition.height || DIRECTOR_VIDEO_HEIGHT,
      renderMs: Date.now() - startedAt, generatedByAi: storyboardForRender.generatedByAi, voicedByAi: storyboardForRender.voicedByAi,
    };
  } finally {
    if (audioServer) await audioServer.close().catch(() => {});
    fs.rmSync(tmpAudioDir, { recursive: true, force: true });
  }
}

const USAGE = `TrioEvo Director's Cut — One-Shot 1080×1920 Video Generator

Usage:
  npx tsx scripts/director-cut.ts <replayId | https://trioevo.com/r/<id> | /path/to/replay.json> \\
    [--duration 30|60|120] [--fps 60|30] [--out output.mp4] [--offline]

Options:
  --duration <30|60|120>   Editorial preset length in seconds (default: 60)
  --fps <60|30>            Output frame rate (default: 60 local, 30 cloudflare)
  --out <path.mp4>         Output MP4 path (default: motion-out/directors-cut/<id>-<dur>s.mp4)
  --offline                Deterministic offline script + audio fallback (no Gemini API calls)
  --force-bundle           Rebuild remotion/build even if fresh
  --progress-json          Emit machine-readable DIRECTOR_PROGRESS NDJSON lines`;

async function main(): Promise<void> {
  loadLocalEnv(REPO_ROOT);
  const args = parseDirectorCliArgs(process.argv.slice(2));
  if (args.help) { console.log(USAGE); return; }
  const request = await resolveDirectorInput(args);
  const result = await runDirectorCutPipeline(request, {
    outPath: args.outPath, durationSec: args.durationSec, fps: args.fps, offline: args.offline, forceBundle: args.forceBundle,
    onProgress: args.progressJson ? evt => process.stdout.write(`${DIRECTOR_PROGRESS_PREFIX}${JSON.stringify(evt)}\n`) : undefined,
    log: args.progressJson ? line => process.stderr.write(`${line}\n`) : line => console.log(line),
  });
  const summary = [
    '', "✓ TrioEvo Director's Cut Complete!",
    `  Output:   ${result.outPath}`,
    `  Size:     ${(result.bytes / 1048576).toFixed(2)} MB (${result.bytes.toLocaleString('en-US')} bytes)`,
    `  Video:    ${result.width}×${result.height} @ ${result.fps} FPS (${result.actualDurationSec.toFixed(1)}s)`,
    `  Pipeline: AI script=${result.generatedByAi ? 'yes' : 'offline'}, AI voice=${result.voicedByAi ? 'yes' : 'offline'}`,
    `  Elapsed:  ${(result.renderMs / 1000).toFixed(1)}s`,
  ].join('\n');
  if (args.progressJson) process.stderr.write(`${summary}\n`);
  else console.log(summary);
}

if (typeof process !== 'undefined' && process.argv[1] && typeof __filename === 'string' && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  main().catch((err) => {
    const safeMsg = err instanceof Error ? err.message.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]') : String(err);
    console.error(`Director's Cut failed: ${safeMsg}`);
    process.exit(1);
  });
}
