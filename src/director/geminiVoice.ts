/** TrioEvo Director's Cut — Signature Hype Analyst TTS & Kinetic Caption Aligner. */
import { isProfaneText } from '../social/username';
import {
  clamp, extractInteractionAudio, extractInteractionText, GeminiHttpError,
  postGeminiJson, resolveGeminiApiKey, round3, writeBinaryInDir,
} from './directorUtils';
import type { DirectorSceneKind, DirectorScenePlan, DirectorStoryboard, VocalDeliveryTone, WordCaption } from './storyboardSchema';

export { extractInteractionAudio };

export const GEMINI_TTS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';
export const GEMINI_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
export const HYPE_ANALYST_SPEAKER = 'TrioEvo Analyst';
export const HYPE_ANALYST_RESERVE_SPEAKER = 'TrioEvo Reserve';
export const HYPE_ANALYST_VOICE = 'Puck';
export const DEFAULT_TTS_SAMPLE_RATE = 24_000;

export const VOCAL_TONE_STYLE_MAP: Record<VocalDeliveryTone, string> = {
  intrigued: 'Charismatic esports analyst with curious, punchy hook energy, crisp diction, brisk pacing, rising intrigue',
  crisp_explainer: 'Clear, upbeat game commentator explaining rules cleanly to a newcomer, friendly brisk cadence, bright articulation',
  building: 'Energetic play-by-play esports caster building momentum, crisp rhythm, escalating excitement',
  awe: 'Genuinely amazed strategy analyst witnessing a brilliant play, slight dramatic emphasis before huge numbers, warm awe',
  explosive: 'Peak tournament finals hype caster on a huge knockout climax, electric excitement, triumphant punchy emphasis',
};

export const SCENE_TIMING_ENVELOPES: Record<
  DirectorSceneKind,
  { voiceStartOffsetSec: number; breathingTailSec: number; minSceneSec: number }
> = {
  cold_open_hook: { voiceStartOffsetSec: 0.12, breathingTailSec: 0.35, minSceneSec: 2.8 },
  rules_micro_onboard: { voiceStartOffsetSec: 0.15, breathingTailSec: 0.4, minSceneSec: 3.5 },
  build_blueprint: { voiceStartOffsetSec: 0.18, breathingTailSec: 0.45, minSceneSec: 5.0 },
  tactical_play: { voiceStartOffsetSec: 0.2, breathingTailSec: 0.7, minSceneSec: 6.0 },
  climax_ko: { voiceStartOffsetSec: 0.18, breathingTailSec: 1.05, minSceneSec: 5.5 },
  damage_autopsy: { voiceStartOffsetSec: 0.18, breathingTailSec: 0.5, minSceneSec: 4.5 },
  outro_cta: { voiceStartOffsetSec: 0.15, breathingTailSec: 0.65, minSceneSec: 3.0 },
};

export interface WavInfo {
  sampleRate: number; numChannels: number; bitsPerSample: number;
  byteRate: number; dataBytes: number; durationSec: number;
}
export interface SynthesizeDirectorVoiceOptions {
  apiKey?: string; offlineFallback?: boolean; fallbackOnApiError?: boolean;
  outDir?: string; outputMode?: 'dataUri' | 'filePath'; useTranscribeAlignment?: boolean;
  concurrency?: number; fetchImpl?: typeof fetch; timeoutMs?: number;
}

// ─── Base64 & Pure WAV Utilities ────────────────────────────────────────────

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const t = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64_CHARS[(t >>> 18) & 63] + B64_CHARS[(t >>> 12) & 63];
    out += (i + 1 < bytes.length ? B64_CHARS[(t >>> 6) & 63] : '=') + (i + 2 < bytes.length ? B64_CHARS[t & 63] : '=');
  }
  return out;
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(clean, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  return Uint8Array.from(atob(clean), (ch) => ch.charCodeAt(0));
}

export const wavBytesToDataUri = (wavBytes: Uint8Array): string => `data:audio/wav;base64,${bytesToBase64(wavBytes)}`;
const readAscii = (b: Uint8Array, off: number, len: number) => String.fromCharCode(...b.subarray(off, off + len));
const isRiffWave = (b: Uint8Array) => b.byteLength >= 12 && readAscii(b, 0, 4) === 'RIFF' && readAscii(b, 8, 4) === 'WAVE';

export function wrapPcmAsWav(pcmBytes: Uint8Array, sampleRate = DEFAULT_TTS_SAMPLE_RATE, numChannels = 1, bitsPerSample = 16): Uint8Array {
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataBytes = pcmBytes.byteLength;
  const wav = new Uint8Array(44 + dataBytes);
  const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const put = (off: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
  put(0, 'RIFF'); v.setUint32(4, 36 + dataBytes, true);
  put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, numChannels, true); v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * blockAlign, true);
  v.setUint16(32, blockAlign, true); v.setUint16(34, bitsPerSample, true);
  put(36, 'data'); v.setUint32(40, dataBytes, true);
  wav.set(pcmBytes, 44);
  return wav;
}

export function createSilentWav(durationSec: number, sampleRate = DEFAULT_TTS_SAMPLE_RATE, numChannels = 1, bitsPerSample = 16): Uint8Array {
  const frames = Math.max(1, Math.round(Math.max(0.05, Number.isFinite(durationSec) ? durationSec : 1) * sampleRate));
  return wrapPcmAsWav(new Uint8Array(frames * ((numChannels * bitsPerSample) / 8)), sampleRate, numChannels, bitsPerSample);
}

export function parseWavHeader(wavBytes: Uint8Array): WavInfo {
  if (wavBytes.byteLength < 44) throw new Error(`Invalid WAV: buffer too small (${wavBytes.byteLength} bytes)`);
  if (!isRiffWave(wavBytes)) throw new Error(`Invalid WAV header: expected RIFF/WAVE, got "${readAscii(wavBytes, 0, 4)}/${readAscii(wavBytes, 8, 4)}"`);

  const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
  let sampleRate = 0, numChannels = 0, bitsPerSample = 0, byteRate = 0, dataBytes = -1;
  for (let off = 12; off + 8 <= wavBytes.byteLength; ) {
    const id = readAscii(wavBytes, off, 4), size = view.getUint32(off + 4, true), start = off + 8;
    if (id === 'fmt ' && start + 16 <= wavBytes.byteLength) {
      numChannels = view.getUint16(start + 2, true);
      sampleRate = view.getUint32(start + 4, true);
      byteRate = view.getUint32(start + 8, true);
      bitsPerSample = view.getUint16(start + 14, true);
    } else if (id === 'data') {
      dataBytes = Math.min(size, Math.max(0, wavBytes.byteLength - start));
    }
    const next = start + size + (size & 1);
    if (next <= off) break;
    off = next;
  }
  if (sampleRate <= 0 || numChannels <= 0 || bitsPerSample <= 0) throw new Error('Invalid WAV: missing or malformed fmt chunk');
  if (dataBytes < 0) throw new Error('Invalid WAV: missing data chunk');
  const computedByteRate = byteRate > 0 ? byteRate : sampleRate * numChannels * (bitsPerSample / 8);
  return { sampleRate, numChannels, bitsPerSample, byteRate: computedByteRate, dataBytes, durationSec: computedByteRate > 0 ? dataBytes / computedByteRate : 0 };
}

// ─── Syllable & Punctuation Caption Aligner ─────────────────────────────────

const NUM_SUFFIX_SYL: readonly [RegExp, number][] = [[/[0-9][TBM]\b/i, 2.2], [/[0-9]K\b/i, 2.0], [/[0-9]×|x$/i, 1.2]];
const RATE_BY_TONE: Record<VocalDeliveryTone, number> = { intrigued: 4.55, crisp_explainer: 4.4, building: 4.75, awe: 4.25, explosive: 4.85 };
const normWord = (w: string) => w.toLowerCase().replace(/^[^a-z0-9!×]+|[^a-z0-9!×]+$/g, '').replace(/['’]s$/, '');

function estimateTokenSyllables(token: string): number {
  const s = token.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
  if (!s) return token.includes('!') ? 0.55 : 0.35;
  if (/\d/.test(s)) {
    const base = [...s.replace(/[^0-9.]/g, '')].reduce((a, ch) => a + (ch === '.' ? 1 : ch === '7' ? 2 : 1.15), 0);
    return Math.max(1.2, base + (NUM_SUFFIX_SYL.find(([re]) => re.test(s))?.[1] ?? 0));
  }
  const lower = s.toLowerCase();
  if (lower.length <= 3) return /^[A-Z]{2,4}$/.test(s) ? s.length * 1.1 : 1;
  return Math.max(1, lower.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g)?.length ?? 1);
}

function estimatePunctuationPause(token: string): number {
  const t = token.trim();
  if (t === '—' || t === '–' || t === '-') return 0.7;
  if (/[.!?…]+["'”’)]*$/.test(t)) return 1.35;
  if (/[,;:]+["'”’)]*$/.test(t)) return 0.85;
  return /[—–-]$/.test(t) ? 0.65 : 0;
}

function resolveEmphasisIndices(tokens: string[], emphasisWords: string[]): Set<number> {
  const out = new Set<number>(), norm = tokens.map(normWord);
  for (const raw of emphasisWords) {
    const pw = raw.trim().split(/\s+/).map(normWord).filter(Boolean);
    if (!pw.length) continue;
    let matched = false;
    for (let i = 0; i <= norm.length - pw.length; i++) {
      if (pw.every((w, j) => norm[i + j] === w)) {
        matched = true;
        for (let j = 0; j < pw.length; j++) out.add(i + j);
      }
    }
    if (!matched && pw.length > 1) {
      pw.filter((w) => w.length >= 4 || /\d/.test(w)).forEach((w) => norm.forEach((nt, idx) => { if (nt === w) out.add(idx); }));
    }
  }
  tokens.forEach((t, i) => { if (/\d/.test(t) || t.includes('!!') || /^(K\.?O\.?!*|TRILLION|BILLION|MILLION)$/i.test(t)) out.add(i); });
  return out;
}

export function estimateSpokenDurationSec(narration: string, vocalTone: VocalDeliveryTone = 'building'): number {
  const tokens = narration.trim().split(/\s+/).filter((t) => t && t !== '—' && t !== '–');
  if (!tokens.length) return 1.5;
  const weight = tokens.reduce((s, tok) => s + estimateTokenSyllables(tok) + 0.25 + estimatePunctuationPause(tok) * 0.7, 0);
  return round3(Math.max(1.2, weight / (RATE_BY_TONE[vocalTone] ?? 4.55) + 0.22));
}

export function alignCaptionWordsToDuration(narration: string, durationSec: number, emphasisWords: string[] = [], startOffsetSec = 0): WordCaption[] {
  const tokens: string[] = [], extraPause: number[] = [];
  for (const tok of narration.trim().split(/\s+/).filter(Boolean)) {
    if ((tok === '—' || tok === '–' || tok === '-') && tokens.length) extraPause[extraPause.length - 1] += 0.75;
    else { tokens.push(tok); extraPause.push(0); }
  }
  if (!tokens.length || !Number.isFinite(durationSec) || durationSec <= 0) return [];

  const leadIn = Math.min(0.04, durationSec * 0.04);
  const usable = Math.max(0.08, durationSec - leadIn - Math.min(0.05, durationSec * 0.04));
  const baseStart = Math.max(0, startOffsetSec) + leadIn;
  const maxEnd = Math.max(0, startOffsetSec) + durationSec;
  const speakW = tokens.map((t) => estimateTokenSyllables(t) + 0.35);
  const pauseW = tokens.map((t, i) => (i === tokens.length - 1 ? 0 : estimatePunctuationPause(t) + extraPause[i]));
  const secPerUnit = usable / Math.max(0.001, speakW.reduce((a, w, i) => a + w + pauseW[i], 0));
  const emph = resolveEmphasisIndices(tokens, emphasisWords);

  let cursor = baseStart;
  const captions: WordCaption[] = tokens.map((word, i) => {
    const dur = Math.max(0.05, speakW[i] * secPerUnit);
    const start = round3(Math.min(cursor, Math.max(baseStart, maxEnd - 0.04)));
    const end = round3(Math.min(maxEnd, Math.max(start + 0.04, i === tokens.length - 1 ? baseStart + usable : cursor + dur)));
    cursor = Math.max(end, cursor + dur + pauseW[i] * secPerUnit);
    return { word, startSec: start, endSec: end, emphasis: emph.has(i) ? true : undefined };
  });
  for (let i = 1; i < captions.length; i++) {
    if (captions[i].startSec < captions[i - 1].endSec) captions[i].startSec = captions[i - 1].endSec;
    if (captions[i].endSec <= captions[i].startSec) captions[i].endSec = round3(Math.min(maxEnd, captions[i].startSec + 0.04));
  }
  return captions;
}

// ─── Gemini 3.8 TTS & Optional 3.5 Transcribe REST Calls ────────────────────

const userPayload = (model: string, content: unknown[], extra: Record<string, unknown>) => ({
  model, input: [{ type: 'user_input', content }], ...extra,
});

const TTS_CTRL_RE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
const MAX_TTS_NARRATION_CHARS = 500;

export function sanitizeTtsNarration(raw: string): string {
  const cleaned = String(raw ?? '').replace(TTS_CTRL_RE, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TTS_NARRATION_CHARS);
  if (!cleaned || isProfaneText(cleaned)) return 'Watch this TrioEvo highlight combo unfold!';
  return cleaned;
}

export async function synthesizeSceneSpeechWav(p: {
  narration: string; vocalTone: VocalDeliveryTone; apiKey: string; fetchImpl: typeof fetch; timeoutMs: number;
}): Promise<{ wavBytes: Uint8Array; info: WavInfo }> {
  const style = VOCAL_TONE_STYLE_MAP[p.vocalTone] ?? VOCAL_TONE_STYLE_MAP.building;
  const safeNarration = sanitizeTtsNarration(p.narration);
  const payload = userPayload(
    GEMINI_TTS_MODEL,
    [{ type: 'text', text: safeNarration, annotations: [{ type: 'speech_metadata', speaker: HYPE_ANALYST_SPEAKER, style }] }],
    {
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: {
          speakers: [
            { speaker: HYPE_ANALYST_SPEAKER, voice: HYPE_ANALYST_VOICE },
            { speaker: HYPE_ANALYST_RESERVE_SPEAKER, voice: HYPE_ANALYST_VOICE },
          ],
        },
      },
    },
  );
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const extracted = extractInteractionAudio(
        await postGeminiJson(GEMINI_TTS_ENDPOINT, p.apiKey, payload, p.fetchImpl, p.timeoutMs, 'Gemini TTS'),
      );
      if (!extracted) throw new Error('Gemini TTS response contained no audio data');
      const raw = base64ToBytes(extracted.data);
      const wavBytes = isRiffWave(raw)
        ? raw
        : wrapPcmAsWav(raw, Number(extracted.mimeType?.match(/rate=(\d+)/i)?.[1]) || DEFAULT_TTS_SAMPLE_RATE, 1, 16);
      return { wavBytes, info: parseWavHeader(wavBytes) };
    } catch (err) {
      if (attempt === 0 && err instanceof GeminiHttpError && err.transient) {
        if (err.status) await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      throw err;
    }
  }
  throw new Error('Gemini TTS synthesis failed');
}

async function tryTranscribeAlign(
  wavBytes: Uint8Array, scene: DirectorScenePlan, durationSec: number, startOffsetSec: number,
  apiKey: string, fetchImpl: typeof fetch, timeoutMs: number,
): Promise<WordCaption[] | null> {
  try {
    const wordSchema = {
      type: 'object',
      required: ['word', 'startSec', 'endSec'],
      properties: { word: { type: 'string' }, startSec: { type: 'number' }, endSec: { type: 'number' } },
    };
    const schema = { type: 'object', required: ['words'], properties: { words: { type: 'array', items: wordSchema } } };
    const payload = userPayload(
      GEMINI_TRANSCRIBE_MODEL,
      [
        { type: 'audio', mime_type: 'audio/wav', data: bytesToBase64(wavBytes) },
        { type: 'text', text: 'Return JSON array of { "word": string, "startSec": number, "endSec": number } for every spoken word.' },
      ],
      { response_format: { type: 'text', mime_type: 'application/json', schema } },
    );
    const rawText = extractInteractionText(await postGeminiJson(GEMINI_TTS_ENDPOINT, apiKey, payload, fetchImpl, timeoutMs, 'Gemini Transcribe'));
    if (!rawText) return null;
    const detected = (JSON.parse(rawText) as { words?: { word: string; startSec: number; endSec: number }[] }).words;
    const base = alignCaptionWordsToDuration(scene.narration, durationSec, scene.emphasisWords, startOffsetSec);
    if (!Array.isArray(detected) || detected.length !== base.length || !detected.length) return null;
    const maxEnd = startOffsetSec + durationSec;
    return base.map((cap, i) => {
      const d = detected[i];
      const s = Number.isFinite(d.startSec) ? round3(clamp(startOffsetSec + d.startSec, startOffsetSec, maxEnd - 0.04)) : cap.startSec;
      const e = Number.isFinite(d.endSec) ? round3(clamp(startOffsetSec + d.endSec, s + 0.04, maxEnd)) : cap.endSec;
      return { ...cap, startSec: s, endSec: e };
    });
  } catch {
    return null;
  }
}

export async function synthesizeDirectorVoice(storyboard: DirectorStoryboard, options: SynthesizeDirectorVoiceOptions = {}): Promise<DirectorStoryboard> {
  const apiKey = resolveGeminiApiKey(options.apiKey);
  const useLiveTts = !options.offlineFallback && Boolean(apiKey);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 45_000;
  const concurrency = clamp(options.concurrency ?? 3, 1, 6);
  const outputMode = options.outputMode ?? 'dataUri';
  const fps = storyboard.fps || 60;
  let anyVoicedByAi = false;
  const updatedScenes: DirectorScenePlan[] = new Array(storyboard.scenes.length);

  const makeSilent = (s: DirectorScenePlan) => {
    const dur = estimateSpokenDurationSec(s.narration, s.vocalTone);
    return { wavBytes: createSilentWav(dur, DEFAULT_TTS_SAMPLE_RATE, 1, 16), voiceDurationSec: dur };
  };

  let nextIdx = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, storyboard.scenes.length) }, async () => {
      while (nextIdx < storyboard.scenes.length) {
        const idx = nextIdx++;
        const scene = storyboard.scenes[idx];
        const env = SCENE_TIMING_ENVELOPES[scene.kind] ?? SCENE_TIMING_ENVELOPES.tactical_play;
        let wavBytes: Uint8Array, voiceDurationSec: number, sceneVoicedByAi = false;

        if (useLiveTts && apiKey) {
          try {
            const res = await synthesizeSceneSpeechWav({ narration: scene.narration, vocalTone: scene.vocalTone, apiKey, fetchImpl, timeoutMs });
            wavBytes = res.wavBytes;
            voiceDurationSec = round3(Math.max(0.25, res.info.durationSec));
            sceneVoicedByAi = anyVoicedByAi = true;
          } catch (err) {
            if (options.fallbackOnApiError === false) throw err;
            ({ wavBytes, voiceDurationSec } = makeSilent(scene));
          }
        } else {
          ({ wavBytes, voiceDurationSec } = makeSilent(scene));
        }

        const file = `scene-${String(idx + 1).padStart(2, '0')}-${scene.id.replace(/[^a-zA-Z0-9_-]/g, '-')}.wav`;
        const writtenPath = options.outDir ? await writeBinaryInDir(options.outDir, file, wavBytes) : undefined;
        const voiceAudioSrc = outputMode === 'filePath' && writtenPath ? writtenPath : wavBytesToDataUri(wavBytes);
        const captions =
          (sceneVoicedByAi && options.useTranscribeAlignment && apiKey
            ? await tryTranscribeAlign(wavBytes, scene, voiceDurationSec, env.voiceStartOffsetSec, apiKey, fetchImpl, timeoutMs)
            : null) ?? alignCaptionWordsToDuration(scene.narration, voiceDurationSec, scene.emphasisWords, env.voiceStartOffsetSec);

        const reqSec = Math.max(env.minSceneSec, env.voiceStartOffsetSec + voiceDurationSec + env.breathingTailSec);
        updatedScenes[idx] = {
          ...scene, durationSec: round3(Math.max(1, Math.ceil(reqSec * fps)) / fps),
          voiceAudioSrc, voiceDurationSec, voiceStartOffsetSec: env.voiceStartOffsetSec, captions,
        };
      }
    }),
  );

  const totalFrames = updatedScenes.reduce((acc, s) => acc + Math.max(1, Math.round(s.durationSec * fps)), 0);
  return {
    ...storyboard,
    narratorVoice: { ...storyboard.narratorVoice, speaker: HYPE_ANALYST_SPEAKER, prebuiltVoice: HYPE_ANALYST_VOICE },
    scenes: updatedScenes, totalDurationSec: round3(totalFrames / fps), totalFrames, voicedByAi: anyVoicedByAi,
  };
}
