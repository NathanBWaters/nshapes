/**
 * 100% On-Device Highlight Video Capture (`videoCapture.ts`, zero server rendering cost).
 *
 * Captures a crisp 9:16 vertical (720×1280) shareable highlight clip directly on
 * the player's device in real time (~4.2s) combining:
 *   - Storybook-ink header (Player, Fighter, Mode/Level, Stars/Victory)
 *   - Animated enemy HP bar & live damage burst choreography from the run's peak hit / pace trace
 *   - Full Build Loadout strip (Weapons + Evolutions)
 *   - Real mastered Web Audio SFX tapped directly from `chip.tapAudioStream()`
 *
 * Exports `video/mp4` where browser `MediaRecorder` supports it (Safari / Chrome 126+),
 * falling back seamlessly to `video/webm`, and delivers via native Web Share (`files`)
 * or direct download. On unsupported environments, cleanly returns `{ supported: false }`
 * so callers can fall back to the instant PNG Card + Replay Link without error.
 */
import { Platform } from 'react-native';
import { band } from '@/audio';
import { chip } from '@/audio/chip';
import { getArmoryWeapon } from '@/adventure/data/armory';
import {
  formatClearTime,
  type PaceTracePoint,
  type SocialBuildSnapshot,
  type SocialRunStats,
} from './protocol';

export interface HighlightVideoInput {
  displayName: string;
  mode: 'adventure' | 'summit';
  replayId?: string | null;
  stats: SocialRunStats;
  build: SocialBuildSnapshot;
  paceTrace: readonly PaceTracePoint[];
  /** Optional progress callback (`0..1`). */
  onProgress?: (progress: number) => void;
}

export interface HighlightVideoResult {
  ok: boolean;
  supported: boolean;
  mimeType?: string;
  channel?: 'web_share_file' | 'download' | 'unsupported' | 'failed';
  message: string;
}

const PREFERRED_MIME_TYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
] as const;

export function detectSupportedVideoMimeType(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const MR = (globalThis as { MediaRecorder?: typeof MediaRecorder }).MediaRecorder;
  if (!MR || typeof MR.isTypeSupported !== 'function') return null;
  for (const mime of PREFERRED_MIME_TYPES) {
    try {
      if (MR.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported probe
    }
  }
  return null;
}

export function isOnDeviceVideoCaptureSupported(): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  if (!detectSupportedVideoMimeType()) return false;
  const probe = document.createElement('canvas') as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream };
  return typeof probe.captureStream === 'function';
}

const CLIP_DURATION_MS = 4200;
const FPS = 30;
const W = 720;
const H = 1280;

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeOutBack(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawHighlightFrame(
  ctx: CanvasRenderingContext2D,
  input: HighlightVideoInput,
  tMs: number,
) {
  const p = Math.max(0, Math.min(1, tMs / CLIP_DURATION_MS));
  const { stats, build, displayName } = input;

  // Backdrop
  ctx.fillStyle = '#1C1917';
  ctx.fillRect(0, 0, W, H);

  // Outer comic storybook frame
  roundRect(ctx, 24, 24, W - 48, H - 48, 32);
  ctx.fillStyle = '#F4EFE6';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#1A1715';
  ctx.stroke();

  // Dark Onyx Hero Band
  roundRect(ctx, 24, 24, W - 48, 286, 28);
  ctx.fillStyle = '#1C1917';
  ctx.fill();
  ctx.fillStyle = '#F5B800';
  ctx.fillRect(27, 304, W - 54, 8);

  // Mode Pill
  const modeLabel =
    input.mode === 'summit'
      ? build.dailyDate
        ? `STARFALL SUMMIT DAILY · ${build.dailyDate}`
        : `STARFALL SUMMIT${stats.ascension ? ` · A${stats.ascension}` : ''}`
      : `ADVENTURE ${build.levelId ?? ''} ${(build.levelName ?? '').toUpperCase()}`.trim();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFF7E0';
  ctx.font = '900 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(modeLabel, W / 2, 82);

  // Player Name + Critter
  ctx.fillStyle = '#FFE033';
  ctx.font = '900 46px system-ui, -apple-system, sans-serif';
  ctx.fillText(displayName, W / 2, 148);
  ctx.fillStyle = '#E7E0D5';
  ctx.font = '800 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${build.fighter}${build.foeName ? `  VS  ${build.foeName}` : ''}`,
    W / 2,
    188,
  );

  // Animated Star / Victory Stamp (Beat 1: 0.2s–1.1s)
  const starCount = input.mode === 'adventure' ? Math.max(0, Math.min(3, stats.stars)) : stats.victory ? 3 : 1;
  for (let i = 0; i < 3; i++) {
    const startT = 220 + i * 240;
    const localP = Math.max(0, Math.min(1, (tMs - startT) / 200));
    const earned = i < starCount;
    const cx = W / 2 + (i - 1) * 92;
    const cy = 252 - (i === 1 ? 10 : 0);
    const scale = earned ? easeOutBack(localP) * (i === 1 ? 1.15 : 1) : 0.9;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.fillStyle = earned && localP > 0 ? '#F5B800' : '#35302B';
    ctx.font = '900 58px system-ui, -apple-system, sans-serif';
    ctx.fillText('★', 0, 20);
    ctx.restore();
  }

  // Animated Arena / Enemy HP Melt + Peak Hit Explosion (Beat 2: 0.9s–2.6s)
  roundRect(ctx, 52, 344, W - 104, 340, 22);
  ctx.fillStyle = '#E8F3E4';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#1A1715';
  ctx.stroke();

  // Enemy HP Bar draining smoothly along paceTrace
  const meltP = easeOutCubic((tMs - 850) / 1400);
  const trace = input.paceTrace;
  let hpPct = 1 - meltP;
  if (trace.length >= 2) {
    const idx = Math.min(trace.length - 1, Math.floor(meltP * (trace.length - 1)));
    hpPct = trace[idx].foeHpPct;
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1A1715';
  ctx.font = '900 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(build.foeName ? `${build.foeName.toUpperCase()} HP` : 'ENEMY HP', 84, 390);

  roundRect(ctx, 84, 406, W - 168, 30, 10);
  ctx.fillStyle = '#E7E0D5';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1A1715';
  ctx.stroke();

  if (hpPct > 0.01) {
    roundRect(ctx, 86, 408, Math.max(12, (W - 172) * hpPct), 26, 8);
    ctx.fillStyle = hpPct > 0.4 ? '#EF4444' : '#DC2626';
    ctx.fill();
  }

  // Animated Geometric SET Triad converging into Peak Hit Starburst
  const burstP = Math.max(0, Math.min(1, (tMs - 1400) / 500));
  const shapes = ['#F97316', '#0EA5E9', '#EC4899'];
  for (let i = 0; i < 3; i++) {
    const cardP = easeOutCubic((tMs - (900 + i * 110)) / 360);
    const sx = 170 + i * 190;
    const sy = 560 - Math.sin(cardP * Math.PI) * 44;
    const alpha = Math.max(0, 1 - burstP * 1.4);
    if (alpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = alpha;
      roundRect(ctx, sx - 58, sy - 68, 116, 136, 16);
      ctx.fillStyle = '#FFFDF5';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#1A1715';
      ctx.stroke();
      ctx.fillStyle = shapes[i];
      ctx.beginPath();
      if (i === 0) {
        ctx.arc(sx, sy, 26, 0, Math.PI * 2);
      } else if (i === 1) {
        ctx.moveTo(sx, sy - 28);
        ctx.lineTo(sx + 28, sy + 24);
        ctx.lineTo(sx - 28, sy + 24);
        ctx.closePath();
      } else {
        ctx.moveTo(sx + 6, sy - 30);
        ctx.lineTo(sx - 22, sy + 4);
        ctx.lineTo(sx - 2, sy + 4);
        ctx.lineTo(sx - 8, sy + 30);
        ctx.lineTo(sx + 22, sy - 4);
        ctx.lineTo(sx + 2, sy - 4);
        ctx.closePath();
      }
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#1A1715';
      ctx.stroke();
      ctx.restore();
    }
  }

  // Peak Hit Comic Burst Callout (Beat 2.5: 1.5s–3.8s)
  if (tMs >= 1450) {
    const pop = easeOutBack((tMs - 1450) / 260);
    ctx.save();
    ctx.translate(W / 2, 558);
    ctx.scale(pop, pop);
    // Golden shockwave ring
    const ringP = Math.max(0, Math.min(1, (tMs - 1450) / 600));
    if (ringP < 1) {
      ctx.strokeStyle = `rgba(245, 184, 0, ${(1 - ringP).toFixed(2)})`;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, 0, 50 + ringP * 110, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#DC2626';
    ctx.font = '900 22px system-ui, -apple-system, sans-serif';
    ctx.fillText('PEAK SINGLE-SET HIT', 0, -34);
    ctx.fillStyle = '#1A1715';
    ctx.font = '900 76px system-ui, -apple-system, sans-serif';
    ctx.fillText(`-${stats.biggestHit.toLocaleString('en-US')}`, 4, 34);
    ctx.fillStyle = '#FFE033';
    ctx.fillText(`-${stats.biggestHit.toLocaleString('en-US')}`, 0, 30);
    ctx.restore();
  }

  // 3 Competitive Stat Tiles punching in (Beat 3: 2.1s–3.2s)
  const tiles = [
    { label: 'DAMAGE / MIN', value: stats.dpm.toLocaleString('en-US'), color: '#1A1715', at: 2100 },
    { label: 'CLEAR TIME', value: formatClearTime(stats.clearMs), color: '#0F766E', at: 2300 },
    { label: 'BIGGEST HIT', value: stats.biggestHit.toLocaleString('en-US'), color: '#DC2626', at: 2500 },
  ];
  tiles.forEach((tile, idx) => {
    const local = easeOutBack((tMs - tile.at) / 220);
    if (local <= 0) return;
    const bx = 52 + idx * 212;
    const by = 716;
    ctx.save();
    ctx.translate(bx + 96, by + 76);
    ctx.scale(local, local);
    roundRect(ctx, -96, -76, 192, 152, 18);
    ctx.fillStyle = '#FFFDF5';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#1A1715';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#57534E';
    ctx.font = '900 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(tile.label, 0, -28);
    ctx.fillStyle = tile.color;
    ctx.font = '900 38px system-ui, -apple-system, sans-serif';
    ctx.fillText(tile.value, 0, 26);
    ctx.restore();
  });

  // Build Loadout Showcase
  ctx.textAlign = 'left';
  ctx.fillStyle = '#57534E';
  ctx.font = '900 17px system-ui, -apple-system, sans-serif';
  ctx.fillText('BUILD LOADOUT', 56, 922);

  build.weapons.slice(0, 6).forEach((w, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 52 + col * 314;
    const y = 940 + row * 66;
    roundRect(ctx, x, y, 300, 54, 14);
    ctx.fillStyle = w.evolutionId ? '#F5F3FF' : '#FFFDF5';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = w.evolutionId ? '#7C3AED' : '#1A1715';
    ctx.stroke();

    const name = (getArmoryWeapon(w.id)?.name ?? w.id).slice(0, 20);
    ctx.fillStyle = '#1A1715';
    ctx.font = '900 19px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${name}${w.level > 1 ? ` L${w.level}` : ''}`, x + 16, y + 34);
  });

  // Footer CTA + progress bar
  ctx.textAlign = 'center';
  ctx.fillStyle = '#1A1715';
  ctx.font = '900 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('NSHAPES · CAN YOU BEAT THIS RUN?', W / 2, 1188);
  if (input.replayId) {
    ctx.fillStyle = '#0F766E';
    ctx.font = '900 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(`REPLAY CODE #${input.replayId}`, W / 2, 1222);
  }

  // Subtle timeline progress bar at bottom edge
  ctx.fillStyle = '#F5B800';
  ctx.fillRect(48, H - 36, (W - 96) * p, 6);
}

/**
 * Record and export a 100% on-device Highlight Video clip (with live Web Audio)
 * in real time (~4.2s) with zero server compute cost.
 */
export async function captureHighlightVideo(input: HighlightVideoInput): Promise<HighlightVideoResult> {
  const mimeType = detectSupportedVideoMimeType();
  if (!mimeType || !isOnDeviceVideoCaptureSupported()) {
    return {
      ok: false,
      supported: false,
      channel: 'unsupported',
      message: 'Direct video capture is not supported on this device—use Share to send your PNG Card & Replay Link!',
    };
  }

  const canvas = document.createElement('canvas') as HTMLCanvasElement & {
    captureStream: (fps?: number) => MediaStream;
  };
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { ok: false, supported: false, channel: 'failed', message: 'Canvas unavailable.' };
  }

  const videoStream = canvas.captureStream(FPS);
  const audioTap = chip.tapAudioStream();
  const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
  if (audioTap) {
    combinedTracks.push(...audioTap.stream.getAudioTracks());
  }
  const combinedStream = new MediaStream(combinedTracks);

  const chunks: Blob[] = [];
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond: 3_500_000,
    });
  } catch {
    audioTap?.disconnect();
    return { ok: false, supported: false, channel: 'failed', message: 'Video recorder unavailable.' };
  }

  recorder.ondataavailable = ev => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopPromise = new Promise<Blob>(resolve => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType }));
    };
  });

  // Trigger synchronized real Web Audio cues during capture so the exported clip has authentic NShapes sound!
  const soundTimers: ReturnType<typeof setTimeout>[] = [
    setTimeout(() => band.cue('star', { amount: 1 }), 280),
    setTimeout(() => band.cue('star', { amount: 2 }), 520),
    setTimeout(() => band.cue('star', { amount: Math.max(1, input.stats.stars) }), 760),
    setTimeout(() => band.cue('blast', { amount: input.stats.biggestHit }), 1460),
    setTimeout(() => band.cue('multStep', { slot: 0 }), 2120),
    setTimeout(() => band.cue('multStep', { slot: 1 }), 2320),
    setTimeout(() => band.cue('register'), 2540),
  ];

  recorder.start(100);
  const startAt = performance.now();

  let rafId = 0;
  try {
    await new Promise<void>(resolve => {
      const tick = () => {
        const elapsed = performance.now() - startAt;
        drawHighlightFrame(ctx, input, elapsed);
        input.onProgress?.(Math.min(1, elapsed / CLIP_DURATION_MS));
        if (elapsed >= CLIP_DURATION_MS) {
          resolve();
          return;
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    });
  } finally {
    if (rafId) cancelAnimationFrame(rafId);
    soundTimers.forEach(clearTimeout);
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    videoStream.getTracks().forEach(t => t.stop());
    audioTap?.disconnect();
  }

  const blob = await stopPromise;
  const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
  const fileName = `nshapes-highlight-${input.replayId ?? input.build.levelId ?? 'run'}.${ext}`;

  // Prefer native Web Share with video file on mobile browsers, else download directly
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (nav && typeof nav.share === 'function' && typeof nav.canShare === 'function' && typeof File !== 'undefined') {
    try {
      const file = new File([blob], fileName, { type: mimeType });
      if (nav.canShare({ files: [file] })) {
        await nav.share({
          title: `${input.displayName}'s NShapes Highlight`,
          text: `Watch my NShapes highlight (${input.stats.dpm.toLocaleString('en-US')} DPM · ${input.stats.biggestHit.toLocaleString('en-US')} Peak Hit)!`,
          files: [file],
        });
        return { ok: true, supported: true, mimeType, channel: 'web_share_file', message: 'Highlight video shared!' };
      }
    } catch {
      // Fall through to direct download
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return {
      ok: true,
      supported: true,
      mimeType,
      channel: 'download',
      message: `Saved ${fileName} with audio!`,
    };
  } catch {
    return { ok: false, supported: true, mimeType, channel: 'failed', message: 'Could not save highlight video.' };
  }
}
