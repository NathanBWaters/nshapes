/**
 * Deterministic Offline Web Audio Renderer for 60 FPS Server/Mac Clip Export.
 */
import { chip } from '@/audio/chip';

const SAMPLE_RATE = 48_000;
const CHANNELS = 2;

export interface ClipOfflineAudioSession {
  setTimeMs: (ms: number) => void;
  renderWavBase64: () => Promise<string | null>;
  dispose: () => void;
}

export function encodeAudioBufferToWavBytes(buffer: AudioBuffer): Uint8Array {
  const numChannels = Math.max(1, Math.min(2, buffer.numberOfChannels));
  const numFrames = buffer.length;
  const blockAlign = numChannels * 2;
  const dataBytes = numFrames * blockAlign;
  const out = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(out);

  const writeStr = (off: number, str: string) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };
  const writePcm = (ptr: number, raw: number) => {
    const s = Math.max(-1, Math.min(1, raw || 0));
    view.setInt16(ptr, Math.round(s * (s < 0 ? 0x8000 : 0x7fff)), true);
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  const ch0 = buffer.getChannelData(0);
  const ch1 = numChannels > 1 ? buffer.getChannelData(1) : ch0;
  let ptr = 44;
  for (let i = 0; i < numFrames; i++) {
    writePcm(ptr, ch0[i]);
    ptr += 2;
    if (numChannels > 1) { writePcm(ptr, ch1[i]); ptr += 2; }
  }
  return new Uint8Array(out);
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof btoa !== 'function') return Buffer.from(bytes).toString('base64');
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, Math.min(i + 0x8000, bytes.length))));
  }
  return btoa(binary);
}

export function startClipOfflineAudio(totalDurationMs: number): ClipOfflineAudioSession | null {
  const g = globalThis as { OfflineAudioContext?: typeof OfflineAudioContext; webkitOfflineAudioContext?: typeof OfflineAudioContext };
  const Ctor = g.OfflineAudioContext ?? g.webkitOfflineAudioContext;
  if (!Ctor) return null;

  let offlineCtx: OfflineAudioContext;
  try { offlineCtx = new Ctor(CHANNELS, Math.ceil(Math.max(1, Math.min(60, totalDurationMs / 1000 + 0.8)) * SAMPLE_RATE), SAMPLE_RATE); }
  catch { return null; }

  let virtualSec = 0;
  try { Object.defineProperty(offlineCtx, 'currentTime', { configurable: true, get: () => virtualSec }); } catch { /* ignore */ }

  const restoreChip = chip.useContext(offlineCtx);
  let disposed = false;
  const clearOverride = () => { try { delete (offlineCtx as unknown as { currentTime?: number }).currentTime; } catch { /* ignore */ } };
  const dispose = () => { if (!disposed) { disposed = true; clearOverride(); restoreChip(); } };

  return {
    setTimeMs: ms => { if (Number.isFinite(ms) && ms >= 0) virtualSec = ms / 1000; },
    renderWavBase64: async () => {
      if (disposed) return null;
      try { clearOverride(); return uint8ToBase64(encodeAudioBufferToWavBytes(await offlineCtx.startRendering())); }
      catch { return null; }
      finally { dispose(); }
    },
    dispose,
  };
}
