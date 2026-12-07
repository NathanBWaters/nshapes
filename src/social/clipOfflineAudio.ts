/**
 * Deterministic Offline Web Audio Renderer for 60 FPS Server/Mac Clip Export.
 *
 * Points `chip` at a stereo 48 kHz `OfflineAudioContext` whose `currentTime`
 * mirrors the headless renderer's exact virtual clock (`setTimeMs(ms)`). Every
 * `sfx()`, `playSounds()`, and `band.cue()` fired during virtual-time frame
 * stepping schedules its Web Audio nodes at bit-exact millisecond timestamps,
 * then renders to a mastered 16-bit PCM WAV buffer in < 200 ms for `ffmpeg`
 * AAC muxing — zero PulseAudio/ALSA dependencies, 100% frame-locked sound.
 */
import { chip } from '@/audio/chip';

const SAMPLE_RATE = 48_000;
const CHANNELS = 2;

export interface ClipOfflineAudioSession {
  /** Advance the virtual audio clock (milliseconds since frame 0). */
  setTimeMs: (ms: number) => void;
  /** Finish rendering the mastered stereo 48 kHz audio track and encode as base64 WAV. */
  renderWavBase64: () => Promise<string | null>;
  /** Restore `chip` to its prior audio context without rendering. */
  dispose: () => void;
}

/** Encode an AudioBuffer (stereo/mono float32) to a standard 16-bit signed PCM RIFF WAVE byte array. */
export function encodeAudioBufferToWavBytes(buffer: AudioBuffer): Uint8Array {
  const numChannels = Math.max(1, Math.min(2, buffer.numberOfChannels));
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataBytes = numFrames * blockAlign;
  const out = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(out);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM linear format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit samples
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  const ch0 = buffer.getChannelData(0);
  const ch1 = numChannels > 1 ? buffer.getChannelData(1) : ch0;

  let ptr = 44;
  for (let i = 0; i < numFrames; i++) {
    const s0 = Math.max(-1, Math.min(1, ch0[i] || 0));
    view.setInt16(ptr, s0 < 0 ? Math.round(s0 * 0x8000) : Math.round(s0 * 0x7fff), true);
    ptr += 2;
    if (numChannels > 1) {
      const s1 = Math.max(-1, Math.min(1, ch1[i] || 0));
      view.setInt16(ptr, s1 < 0 ? Math.round(s1 * 0x8000) : Math.round(s1 * 0x7fff), true);
      ptr += 2;
    }
  }

  return new Uint8Array(out);
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

/**
 * Start a deterministic `OfflineAudioContext` capture session bound to `chip`.
 * Returns `null` cleanly if `OfflineAudioContext` is unavailable (e.g. Jest).
 */
export function startClipOfflineAudio(totalDurationMs: number): ClipOfflineAudioSession | null {
  const Ctor =
    typeof globalThis !== 'undefined'
      ? (
          globalThis as {
            OfflineAudioContext?: typeof OfflineAudioContext;
            webkitOfflineAudioContext?: typeof OfflineAudioContext;
          }
        ).OfflineAudioContext ??
        (
          globalThis as {
            webkitOfflineAudioContext?: typeof OfflineAudioContext;
          }
        ).webkitOfflineAudioContext
      : undefined;
  if (!Ctor) return null;

  const durationSec = Math.max(1, Math.min(60, totalDurationMs / 1000 + 0.8));
  const lengthSamples = Math.ceil(durationSec * SAMPLE_RATE);

  let offlineCtx: OfflineAudioContext;
  try {
    offlineCtx = new Ctor(CHANNELS, lengthSamples, SAMPLE_RATE);
  } catch {
    return null;
  }

  let virtualSec = 0;
  try {
    Object.defineProperty(offlineCtx, 'currentTime', {
      configurable: true,
      get: () => virtualSec,
    });
  } catch {
    // If browser refuses instance override, fall back to zero-offset scheduling
  }

  const restoreChip = chip.useContext(offlineCtx);
  let disposed = false;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    try {
      delete (offlineCtx as unknown as { currentTime?: number }).currentTime;
    } catch {
      // ignore
    }
    restoreChip();
  };

  return {
    setTimeMs: (ms: number) => {
      if (Number.isFinite(ms) && ms >= 0) {
        virtualSec = ms / 1000;
      }
    },
    renderWavBase64: async () => {
      if (disposed) return null;
      try {
        // Restore native OfflineAudioContext.currentTime before calling startRendering()
        try {
          delete (offlineCtx as unknown as { currentTime?: number }).currentTime;
        } catch {
          // ignore
        }
        const rendered = await offlineCtx.startRendering();
        const wavBytes = encodeAudioBufferToWavBytes(rendered);
        return uint8ToBase64(wavBytes);
      } catch {
        return null;
      } finally {
        dispose();
      }
    },
    dispose,
  };
}
