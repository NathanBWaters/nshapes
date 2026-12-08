/**
 * TrioEvo Director's Cut — Signature Hype Analyst TTS & Kinetic Caption Aligner (`src/director/geminiVoice.ts`).
 *
 * Uses one locked signature narrator voice across every video:
 *   - Speaker: `"TrioEvo Analyst"`
 *   - Prebuilt Voice: `"Puck"` (bright, kinetic, charismatic esports analyst energy)
 *   - Model: `gemini-3.8-flash-tts` via `POST https://generativelanguage.googleapis.com/v1beta/interactions`
 *
 * Pure TypeScript + standard `fetch` (zero audio/binary npm dependencies).
 * Includes:
 *  - Pure `Uint8Array` / `DataView` RIFF/WAVE header parser & silent WAV generator
 *  - Phoneme/syllable + punctuation-weighted deterministic word caption aligner
 *  - Optional `gemini-3.5-transcribe` alignment with exact-script spelling lock
 *  - Automatic scene stretching so no spoken sentence is ever truncated
 */
import type {
  DirectorSceneKind,
  DirectorScenePlan,
  DirectorStoryboard,
  VocalDeliveryTone,
  WordCaption,
} from './storyboardSchema';

export const GEMINI_TTS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';
export const GEMINI_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';

export const HYPE_ANALYST_SPEAKER = 'TrioEvo Analyst';
export const HYPE_ANALYST_RESERVE_SPEAKER = 'TrioEvo Reserve';
export const HYPE_ANALYST_VOICE = 'Puck';
export const DEFAULT_TTS_SAMPLE_RATE = 24_000;

/** Speech delivery style prompts mapped from storyboard `VocalDeliveryTone`. */
export const VOCAL_TONE_STYLE_MAP: Record<VocalDeliveryTone, string> = {
  intrigued:
    'Charismatic esports analyst with curious, punchy hook energy, crisp diction, brisk pacing, rising intrigue',
  crisp_explainer:
    'Clear, upbeat game commentator explaining rules cleanly to a newcomer, friendly brisk cadence, bright articulation',
  building:
    'Energetic play-by-play esports caster building momentum, crisp rhythm, escalating excitement',
  awe:
    'Genuinely amazed strategy analyst witnessing a brilliant play, slight dramatic emphasis before huge numbers, warm awe',
  explosive:
    'Peak tournament finals hype caster on a huge knockout climax, electric excitement, triumphant punchy emphasis',
};

/** Per-scene timing envelope preventing narration cutoffs while keeping crisp TikTok pacing. */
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
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  byteRate: number;
  dataBytes: number;
  durationSec: number;
}

export interface SynthesizeDirectorVoiceOptions {
  /** Gemini API key (defaults to `process.env.GEMINI_API_KEY`). */
  apiKey?: string;
  /** Skip live TTS API calls and generate silent WAVs with realistic spoken-timing estimates. */
  offlineFallback?: boolean;
  /** Fall back cleanly to silent WAV if a live TTS call fails after retry. Default `true`. */
  fallbackOnApiError?: boolean;
  /** Optional directory on disk where per-scene WAV files (`scene-01-<id>.wav`) are saved. */
  outDir?: string;
  /**
   * How `scene.voiceAudioSrc` is populated:
   *  - `'dataUri'` (default): self-contained `data:audio/wav;base64,...` (works directly in Remotion & Cloud!)
   *  - `'filePath'`: absolute file path written into `outDir` (requires `outDir`)
   */
  outputMode?: 'dataUri' | 'filePath';
  /** Optionally call `gemini-3.5-transcribe` to refine caption word timestamps against live audio. Default `false`. */
  useTranscribeAlignment?: boolean;
  /** Max parallel TTS scene requests. Default `3`. */
  concurrency?: number;
  /** Injectable `fetch` for tests or custom runtimes. */
  fetchImpl?: typeof fetch;
  /** Per-request timeout in ms. Default `45000`. */
  timeoutMs?: number;
}

// ─── Base64 & Pure WAV Utilities (Zero External Deps) ───────────────────────

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Isomorphic Uint8Array -> base64 encoder (works in Node, Cloudflare Workers, and browsers). */
export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const a = bytes[i];
    const b = i + 1 < len ? bytes[i + 1] : 0;
    const c = i + 2 < len ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += B64_CHARS[(triple >>> 18) & 63];
    out += B64_CHARS[(triple >>> 12) & 63];
    out += i + 1 < len ? B64_CHARS[(triple >>> 6) & 63] : '=';
    out += i + 2 < len ? B64_CHARS[triple & 63] : '=';
  }
  return out;
}

/** Isomorphic base64 -> Uint8Array decoder (works in Node, Cloudflare Workers, and browsers). */
export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(clean, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/** Wrap WAV bytes into a self-contained `data:audio/wav;base64,...` URI for Remotion `<Audio />`. */
export function wavBytesToDataUri(wavBytes: Uint8Array): string {
  return `data:audio/wav;base64,${bytesToBase64(wavBytes)}`;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[offset + i] ?? 0);
  }
  return out;
}

/** Wrap raw little-endian PCM bytes into a standard 44-byte RIFF/WAVE PCM container. */
export function wrapPcmAsWav(
  pcmBytes: Uint8Array,
  sampleRate = DEFAULT_TTS_SAMPLE_RATE,
  numChannels = 1,
  bitsPerSample = 16,
): Uint8Array {
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataBytes = pcmBytes.byteLength;
  const wav = new Uint8Array(44 + dataBytes);
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);
  wav.set(pcmBytes, 44);
  return wav;
}

/**
 * Generate a valid silent PCM WAV file of exact `durationSec`.
 * Used for `offlineFallback` and deterministic unit tests.
 */
export function createSilentWav(
  durationSec: number,
  sampleRate = DEFAULT_TTS_SAMPLE_RATE,
  numChannels = 1,
  bitsPerSample = 16,
): Uint8Array {
  const safeDur = Math.max(0.05, Number.isFinite(durationSec) ? durationSec : 1);
  const numFrames = Math.max(1, Math.round(safeDur * sampleRate));
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const pcmBytes = new Uint8Array(numFrames * blockAlign);
  return wrapPcmAsWav(pcmBytes, sampleRate, numChannels, bitsPerSample);
}

/**
 * Pure JavaScript RIFF/WAVE header parser.
 * Walks arbitrary chunks (`fmt `, `JUNK`, `LIST`, `fact`, `data`, etc.) to measure
 * exact audio duration without assuming fixed 44-byte offsets.
 */
export function parseWavHeader(wavBytes: Uint8Array): WavInfo {
  if (wavBytes.byteLength < 44) {
    throw new Error(`Invalid WAV: buffer too small (${wavBytes.byteLength} bytes)`);
  }
  const riff = readAscii(wavBytes, 0, 4);
  const wave = readAscii(wavBytes, 8, 4);
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    throw new Error(`Invalid WAV header: expected RIFF/WAVE, got "${riff}/${wave}"`);
  }

  const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
  let sampleRate = 0;
  let numChannels = 0;
  let bitsPerSample = 0;
  let byteRate = 0;
  let dataBytes = -1;

  let offset = 12;
  while (offset + 8 <= wavBytes.byteLength) {
    const chunkId = readAscii(wavBytes, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const payloadStart = offset + 8;

    if (chunkId === 'fmt ' && payloadStart + 16 <= wavBytes.byteLength) {
      numChannels = view.getUint16(payloadStart + 2, true);
      sampleRate = view.getUint32(payloadStart + 4, true);
      byteRate = view.getUint32(payloadStart + 8, true);
      bitsPerSample = view.getUint16(payloadStart + 14, true);
    } else if (chunkId === 'data') {
      const available = Math.max(0, wavBytes.byteLength - payloadStart);
      dataBytes = Math.min(chunkSize, available);
    }

    // Chunks are word-aligned (padded to even byte boundary)
    const paddedSize = chunkSize + (chunkSize & 1);
    const nextOffset = payloadStart + paddedSize;
    if (nextOffset <= offset) break;
    offset = nextOffset;
  }

  if (sampleRate <= 0 || numChannels <= 0 || bitsPerSample <= 0) {
    throw new Error('Invalid WAV: missing or malformed fmt chunk');
  }
  if (dataBytes < 0) {
    throw new Error('Invalid WAV: missing data chunk');
  }

  const computedByteRate =
    byteRate > 0 ? byteRate : sampleRate * numChannels * (bitsPerSample / 8);
  const durationSec = computedByteRate > 0 ? dataBytes / computedByteRate : 0;

  return {
    sampleRate,
    numChannels,
    bitsPerSample,
    byteRate: computedByteRate,
    dataBytes,
    durationSec,
  };
}

/** Ensure audio bytes are a valid RIFF/WAVE container (wrapping raw L16 PCM if needed). */
function ensureWavBytes(audioBytes: Uint8Array, mimeType?: string): Uint8Array {
  if (
    audioBytes.byteLength >= 12 &&
    readAscii(audioBytes, 0, 4) === 'RIFF' &&
    readAscii(audioBytes, 8, 4) === 'WAVE'
  ) {
    return audioBytes;
  }
  // Parse optional rate parameter from e.g. `audio/L16;codec=pcm;rate=24000`
  const rateMatch = mimeType ? /rate=(\d+)/i.exec(mimeType) : null;
  const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : DEFAULT_TTS_SAMPLE_RATE;
  return wrapPcmAsWav(audioBytes, sampleRate || DEFAULT_TTS_SAMPLE_RATE, 1, 16);
}

// ─── Syllable & Punctuation Caption Aligner ─────────────────────────────────

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

function estimateNumberSyllables(token: string): number {
  const digits = token.replace(/[^0-9.]/g, '');
  let syl = 0;
  for (const ch of digits) {
    if (ch === '.') syl += 1.0; // "point"
    else if (ch === '7') syl += 2.0; // "sev-en"
    else syl += 1.15;
  }
  // Compact unit suffixes spoken out loud
  if (/[0-9]T\b/i.test(token)) syl += 2.2; // "trillion"
  else if (/[0-9]B\b/i.test(token)) syl += 2.2; // "billion"
  else if (/[0-9]M\b/i.test(token)) syl += 2.2; // "million"
  else if (/[0-9]K\b/i.test(token)) syl += 2.0; // "thousand"
  else if (/[0-9]×|x$/i.test(token)) syl += 1.2; // "times"
  return Math.max(1.2, syl);
}

/** Heuristic English syllable + numeric speech weight for a single display token. */
function estimateTokenSyllables(token: string): number {
  const stripped = token.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
  if (!stripped) {
    // Standalone punctuation like "—" or "!!"
    return token.includes('!') ? 0.55 : 0.35;
  }
  if (/\d/.test(stripped)) {
    return estimateNumberSyllables(stripped);
  }
  const lower = stripped.toLowerCase();
  if (lower.length <= 3) {
    // Acronyms like "KO", "DPS", "MVP" are spelled letter-by-letter
    if (/^[A-Z]{2,4}$/.test(stripped)) return stripped.length * 1.1;
    return 1.0;
  }
  const cleaned = lower.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const groups = cleaned.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

/** Extra post-word pause weight in syllable-equivalents for natural spoken punctuation cadence. */
function estimatePunctuationPause(token: string): number {
  // Don't treat decimal points inside numbers (`71.4`) as sentence pauses
  const trimmed = token.trim();
  if (trimmed === '—' || trimmed === '–' || trimmed === '-') return 0.7;
  if (/[.!?…]+["'”’)]*$/.test(trimmed)) return 1.35;
  if (/[,;:]+["'”’)]*$/.test(trimmed)) return 0.85;
  if (/[—–-]$/.test(trimmed)) return 0.65;
  return 0;
}

function normalizeWordForMatch(word: string): string {
  return word
    .toLowerCase()
    .replace(/^[^a-z0-9!×]+|[^a-z0-9!×]+$/g, '')
    .replace(/['’]s$/, '');
}

/** Build a set of emphasized token indices supporting both single words and multi-word phrases. */
function resolveEmphasisIndices(tokens: string[], emphasisWords: string[]): Set<number> {
  const emphasized = new Set<number>();
  const normalizedTokens = tokens.map(normalizeWordForMatch);

  for (const rawPhrase of emphasisWords) {
    const phraseWords = rawPhrase
      .trim()
      .split(/\s+/)
      .map(normalizeWordForMatch)
      .filter(Boolean);
    if (phraseWords.length === 0) continue;

    if (phraseWords.length === 1) {
      const target = phraseWords[0];
      for (let i = 0; i < normalizedTokens.length; i++) {
        if (normalizedTokens[i] === target) {
          emphasized.add(i);
        }
      }
    } else {
      // Exact contiguous multi-word phrase match (e.g. "Echo Stone", "71.4 trillion")
      let matchedPhrase = false;
      for (let i = 0; i <= normalizedTokens.length - phraseWords.length; i++) {
        let ok = true;
        for (let j = 0; j < phraseWords.length; j++) {
          if (normalizedTokens[i + j] !== phraseWords[j]) {
            ok = false;
            break;
          }
        }
        if (ok) {
          matchedPhrase = true;
          for (let j = 0; j < phraseWords.length; j++) {
            emphasized.add(i + j);
          }
        }
      }
      if (!matchedPhrase) {
        // Fallback: highlight significant (>3 char or numeric) constituent words
        for (const pw of phraseWords) {
          if (pw.length < 4 && !/\d/.test(pw)) continue;
          for (let i = 0; i < normalizedTokens.length; i++) {
            if (normalizedTokens[i] === pw) emphasized.add(i);
          }
        }
      }
    }
  }

  // Always subtly pop big numbers, `!!`, and punchy hype keywords
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/\d/.test(t) || t.includes('!!') || /^(K\.?O\.?!*|TRILLION|BILLION|MILLION)$/i.test(t)) {
      emphasized.add(i);
    }
  }

  return emphasized;
}

/**
 * Estimate realistic spoken voice duration (seconds) for offline fallback / pre-TTS planning.
 */
export function estimateSpokenDurationSec(
  narration: string,
  vocalTone: VocalDeliveryTone = 'building',
): number {
  const tokens = narration
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0 && t !== '—' && t !== '–');
  if (tokens.length === 0) return 1.5;

  let totalWeight = 0;
  for (const tok of tokens) {
    totalWeight += estimateTokenSyllables(tok) + 0.25 + estimatePunctuationPause(tok) * 0.7;
  }

  // Natural hype analyst cadence (~4.3 to 4.9 syllables/sec)
  const rateByTone: Record<VocalDeliveryTone, number> = {
    intrigued: 4.55,
    crisp_explainer: 4.4,
    building: 4.75,
    awe: 4.25,
    explosive: 4.85,
  };
  const rate = rateByTone[vocalTone] ?? 4.55;
  return round3(Math.max(1.2, totalWeight / rate + 0.22));
}

/**
 * Deterministic phoneme/syllable + punctuation-weighted word-level caption aligner.
 *
 * Guarantees:
 *  - 100% of spoken display tokens match the exact script spelling & numbers
 *    (`71.4`, `TRILLION`, `!!`, `Echo Stone`)
 *  - Strictly monotonic, non-overlapping timestamps bounded inside
 *    `[startOffsetSec, startOffsetSec + durationSec]`
 *  - Natural breathing pauses on commas, dashes, and sentence endings
 */
export function alignCaptionWordsToDuration(
  narration: string,
  durationSec: number,
  emphasisWords: string[] = [],
  startOffsetSec = 0,
): WordCaption[] {
  const rawTokens = narration
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  // Merge standalone em-dashes (`—` / `–`) onto the preceding token's pause rather than rendering an orphan dash word
  const tokens: string[] = [];
  const extraPostPause: number[] = [];
  for (const tok of rawTokens) {
    if ((tok === '—' || tok === '–' || tok === '-') && tokens.length > 0) {
      extraPostPause[extraPostPause.length - 1] += 0.75;
    } else {
      tokens.push(tok);
      extraPostPause.push(0);
    }
  }

  if (tokens.length === 0 || !Number.isFinite(durationSec) || durationSec <= 0) {
    return [];
  }

  const leadIn = Math.min(0.04, durationSec * 0.04);
  const tailPad = Math.min(0.05, durationSec * 0.04);
  const usableSec = Math.max(0.08, durationSec - leadIn - tailPad);
  const baseStart = Math.max(0, startOffsetSec) + leadIn;

  const speakWeights = tokens.map((tok) => estimateTokenSyllables(tok) + 0.35);
  const pauseWeights = tokens.map((tok, i) =>
    i === tokens.length - 1 ? 0 : estimatePunctuationPause(tok) + extraPostPause[i],
  );

  let totalWeight = 0;
  for (let i = 0; i < tokens.length; i++) {
    totalWeight += speakWeights[i] + pauseWeights[i];
  }
  const secPerUnit = usableSec / Math.max(0.001, totalWeight);

  const emphasizedSet = resolveEmphasisIndices(tokens, emphasisWords);
  const captions: WordCaption[] = [];
  let cursor = baseStart;
  const maxEnd = Math.max(0, startOffsetSec) + durationSec;

  for (let i = 0; i < tokens.length; i++) {
    const wordDur = Math.max(0.05, speakWeights[i] * secPerUnit);
    const pauseDur = pauseWeights[i] * secPerUnit;
    const start = round3(Math.min(cursor, Math.max(baseStart, maxEnd - 0.04)));
    const rawEnd = i === tokens.length - 1 ? baseStart + usableSec : cursor + wordDur;
    const end = round3(Math.min(maxEnd, Math.max(start + 0.04, rawEnd)));

    captions.push({
      word: tokens[i],
      startSec: start,
      endSec: end,
      emphasis: emphasizedSet.has(i) ? true : undefined,
    });

    cursor = Math.max(end, cursor + wordDur + pauseDur);
  }

  // Final monotonicity safety pass after 3-decimal rounding
  for (let i = 1; i < captions.length; i++) {
    if (captions[i].startSec < captions[i - 1].endSec) {
      captions[i].startSec = captions[i - 1].endSec;
    }
    if (captions[i].endSec <= captions[i].startSec) {
      captions[i].endSec = round3(Math.min(maxEnd, captions[i].startSec + 0.04));
    }
  }

  return captions;
}

// ─── Gemini 3.8 TTS & Optional 3.5 Transcribe REST Calls ────────────────────

/** Extract base64 audio payload and mime type from a Gemini Interactions audio response. */
export function extractInteractionAudio(json: unknown): { data: string; mimeType?: string } | null {
  if (!json || typeof json !== 'object') return null;
  const obj = json as Record<string, unknown>;

  if (obj.output_audio && typeof obj.output_audio === 'object') {
    const oa = obj.output_audio as Record<string, unknown>;
    if (typeof oa.data === 'string' && oa.data.length > 0) {
      return {
        data: oa.data,
        mimeType: typeof oa.mime_type === 'string' ? oa.mime_type : undefined,
      };
    }
  }

  // Standard Interactions API `steps` -> `model_output` -> `content[]` item with `type === 'audio'`
  if (Array.isArray(obj.steps)) {
    for (let i = obj.steps.length - 1; i >= 0; i--) {
      const step = obj.steps[i];
      if (!step || typeof step !== 'object') continue;
      const s = step as Record<string, unknown>;
      if (s.type !== 'model_output' && s.type !== undefined) continue;
      if (Array.isArray(s.content)) {
        for (const item of s.content) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          if (rec.type === 'audio' && typeof rec.data === 'string' && rec.data.length > 0) {
            return {
              data: rec.data,
              mimeType: typeof rec.mime_type === 'string' ? rec.mime_type : undefined,
            };
          }
        }
      }
    }
  }

  // Alternate Interactions API `outputs` array
  if (Array.isArray(obj.outputs)) {
    for (const out of obj.outputs) {
      if (!out || typeof out !== 'object') continue;
      const rec = out as Record<string, unknown>;
      if (rec.type === 'audio' && typeof rec.data === 'string' && rec.data.length > 0) {
        return {
          data: rec.data,
          mimeType: typeof rec.mime_type === 'string' ? rec.mime_type : undefined,
        };
      }
    }
  }

  return null;
}

/** Synthesize a single narration transcript via `gemini-3.8-flash-tts` ("TrioEvo Analyst" / "Puck"). */
export async function synthesizeSceneSpeechWav(params: {
  narration: string;
  vocalTone: VocalDeliveryTone;
  apiKey: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
}): Promise<{ wavBytes: Uint8Array; info: WavInfo }> {
  const style = VOCAL_TONE_STYLE_MAP[params.vocalTone] ?? VOCAL_TONE_STYLE_MAP.building;
  const payload = {
    model: GEMINI_TTS_MODEL,
    input: [
      {
        type: 'user_input',
        content: [
          {
            type: 'text',
            text: params.narration,
            annotations: [
              {
                type: 'speech_metadata',
                speaker: HYPE_ANALYST_SPEAKER,
                style,
              },
            ],
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: {
        // Gemini 3.8 Interactions `speech_config.speakers` requires 2..10 entries;
        // both map to `Puck` while all narration annotations speak exclusively as `TrioEvo Analyst`.
        speakers: [
          { speaker: HYPE_ANALYST_SPEAKER, voice: HYPE_ANALYST_VOICE },
          { speaker: HYPE_ANALYST_RESERVE_SPEAKER, voice: HYPE_ANALYST_VOICE },
        ],
      },
    },
  };

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeoutMs);
    try {
      const res = await params.fetchImpl(GEMINI_TTS_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': params.apiKey,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!res.ok) {
        const snippet = (await res.text().catch(() => '')).slice(0, 260);
        const err = new Error(`Gemini TTS HTTP ${res.status}: ${snippet}`);
        if ((res.status === 429 || res.status >= 500) && attempt === 0) {
          lastErr = err;
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
        throw err;
      }

      const json = (await res.json()) as unknown;
      const extracted = extractInteractionAudio(json);
      if (!extracted) {
        throw new Error('Gemini TTS response contained no audio data');
      }

      const decoded = base64ToBytes(extracted.data);
      const wavBytes = ensureWavBytes(decoded, extracted.mimeType);
      const info = parseWavHeader(wavBytes);
      return { wavBytes, info };
    } catch (err) {
      lastErr = err;
      if (attempt === 0 && err instanceof Error && err.name === 'AbortError') {
        continue;
      }
      if (attempt >= 1) throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('Gemini TTS synthesis failed');
}

/**
 * Optional `gemini-3.5-transcribe` word-level timestamp alignment.
 * Maps detected word timing anchors back onto the exact script display tokens
 * (so numbers like `71.4` and names like `Echo Stone` never drift in spelling),
 * falling back cleanly to `alignCaptionWordsToDuration` if anything mismatches.
 */
async function tryTranscribeAlign(params: {
  wavBytes: Uint8Array;
  narration: string;
  durationSec: number;
  emphasisWords: string[];
  startOffsetSec: number;
  apiKey: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
}): Promise<WordCaption[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);
  try {
    const res = await params.fetchImpl(GEMINI_TTS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': params.apiKey,
      },
      body: JSON.stringify({
        model: GEMINI_TRANSCRIBE_MODEL,
        input: [
          {
            type: 'user_input',
            content: [
              {
                type: 'audio',
                mime_type: 'audio/wav',
                data: bytesToBase64(params.wavBytes),
              },
              {
                type: 'text',
                text: 'Return JSON array of { "word": string, "startSec": number, "endSec": number } for every spoken word.',
              },
            ],
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            required: ['words'],
            properties: {
              words: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['word', 'startSec', 'endSec'],
                  properties: {
                    word: { type: 'string' },
                    startSec: { type: 'number' },
                    endSec: { type: 'number' },
                  },
                },
              },
            },
          },
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const json = (await res.json()) as Record<string, unknown>;
    const rawText =
      typeof json.output_text === 'string'
        ? json.output_text
        : Array.isArray(json.steps)
          ? json.steps
              .flatMap((s: unknown) =>
                s && typeof s === 'object' && Array.isArray((s as Record<string, unknown>).content)
                  ? ((s as Record<string, unknown>).content as Record<string, unknown>[])
                      .filter((c) => typeof c.text === 'string')
                      .map((c) => String(c.text))
                  : [],
              )
              .join('')
          : '';
    if (!rawText.trim()) return null;

    const parsed = JSON.parse(rawText.trim()) as {
      words?: { word: string; startSec: number; endSec: number }[];
    };
    const detected = Array.isArray(parsed.words) ? parsed.words : [];
    const baseCaptions = alignCaptionWordsToDuration(
      params.narration,
      params.durationSec,
      params.emphasisWords,
      params.startOffsetSec,
    );

    // Only accept transcribe timings when word count closely tracks script length;
    // preserve exact script word spelling & emphasis flags!
    if (detected.length === baseCaptions.length && detected.length > 0) {
      const maxEnd = params.startOffsetSec + params.durationSec;
      return baseCaptions.map((cap, i) => {
        const d = detected[i];
        const s = Number.isFinite(d.startSec)
          ? round3(Math.max(params.startOffsetSec, Math.min(maxEnd - 0.04, params.startOffsetSec + d.startSec)))
          : cap.startSec;
        const e = Number.isFinite(d.endSec)
          ? round3(Math.max(s + 0.04, Math.min(maxEnd, params.startOffsetSec + d.endSec)))
          : cap.endSec;
        return { ...cap, startSec: s, endSec: e };
      });
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function loadNodeFsAndPath(): Promise<{
  fs: { mkdir: (dir: string, opts?: { recursive?: boolean }) => Promise<string | undefined>; writeFile: (file: string, data: Uint8Array) => Promise<void> };
  path: { resolve: (...segments: string[]) => string };
}> {
  const fsMod = ['fs', 'promises'].join('/');
  const pathMod = ['pa', 'th'].join('');
  if (typeof require === 'function') {
    // Dynamic string avoids Metro/Webpack statically bundling Node builtins for mobile/web
    const dynamicRequire = require as (id: string) => unknown;
    return {
      fs: dynamicRequire(fsMod) as {
        mkdir: (dir: string, opts?: { recursive?: boolean }) => Promise<string | undefined>;
        writeFile: (file: string, data: Uint8Array) => Promise<void>;
      },
      path: dynamicRequire(pathMod) as { resolve: (...segments: string[]) => string },
    };
  }
  const nodeFs = 'node:' + fsMod;
  const nodePath = 'node:' + pathMod;
  const [fs, path] = await Promise.all([
    import(/* webpackIgnore: true */ nodeFs),
    import(/* webpackIgnore: true */ nodePath),
  ]);
  return { fs, path };
}

async function maybeWriteSceneWav(
  outDir: string,
  sceneIndex: number,
  sceneId: string,
  wavBytes: Uint8Array,
): Promise<string> {
  const { fs, path } = await loadNodeFsAndPath();
  await fs.mkdir(outDir, { recursive: true });
  const safeId = sceneId.replace(/[^a-zA-Z0-9_-]/g, '-');
  const fileName = `scene-${String(sceneIndex + 1).padStart(2, '0')}-${safeId}.wav`;
  const filePath = path.resolve(outDir, fileName);
  await fs.writeFile(filePath, wavBytes);
  return filePath;
}

/**
 * Synthesize the locked Signature Hype Analyst voiceover (`TrioEvo Analyst` / `Puck`)
 * for every scene in a `DirectorStoryboard`, align word-level kinetic captions,
 * and stretch scene durations to exact frame boundaries so NO narration is ever cut off.
 */
export async function synthesizeDirectorVoice(
  storyboard: DirectorStoryboard,
  options: SynthesizeDirectorVoiceOptions = {},
): Promise<DirectorStoryboard> {
  const apiKey =
    options.apiKey ??
    (typeof process !== 'undefined' ? process.env?.GEMINI_API_KEY : undefined);
  const useLiveTts = !options.offlineFallback && Boolean(apiKey && apiKey.trim().length > 0);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 45_000;
  const concurrency = Math.max(1, Math.min(6, options.concurrency ?? 3));
  const outputMode = options.outputMode ?? 'dataUri';
  const fps = storyboard.fps || 60;

  let anyVoicedByAi = false;
  const updatedScenes: DirectorScenePlan[] = new Array(storyboard.scenes.length);

  const processScene = async (scene: DirectorScenePlan, idx: number): Promise<void> => {
    const env = SCENE_TIMING_ENVELOPES[scene.kind] ?? SCENE_TIMING_ENVELOPES.tactical_play;
    const voiceStartOffsetSec = env.voiceStartOffsetSec;

    let wavBytes: Uint8Array;
    let voiceDurationSec: number;
    let sceneVoicedByAi = false;

    if (useLiveTts && apiKey) {
      try {
        const result = await synthesizeSceneSpeechWav({
          narration: scene.narration,
          vocalTone: scene.vocalTone,
          apiKey: apiKey.trim(),
          fetchImpl,
          timeoutMs,
        });
        wavBytes = result.wavBytes;
        voiceDurationSec = round3(Math.max(0.25, result.info.durationSec));
        sceneVoicedByAi = true;
        anyVoicedByAi = true;
      } catch (err) {
        if (options.fallbackOnApiError === false) {
          throw err;
        }
        voiceDurationSec = estimateSpokenDurationSec(scene.narration, scene.vocalTone);
        wavBytes = createSilentWav(voiceDurationSec, DEFAULT_TTS_SAMPLE_RATE, 1, 16);
      }
    } else {
      voiceDurationSec = estimateSpokenDurationSec(scene.narration, scene.vocalTone);
      wavBytes = createSilentWav(voiceDurationSec, DEFAULT_TTS_SAMPLE_RATE, 1, 16);
    }

    // Optional file dump to `outDir`
    let writtenPath: string | undefined;
    if (options.outDir) {
      writtenPath = await maybeWriteSceneWav(options.outDir, idx, scene.id, wavBytes);
    }
    const voiceAudioSrc =
      outputMode === 'filePath' && writtenPath ? writtenPath : wavBytesToDataUri(wavBytes);

    // Word-level kinetic captions (optional 3.5-transcribe refinement + rock-solid deterministic aligner)
    let captions: WordCaption[] | null = null;
    if (sceneVoicedByAi && options.useTranscribeAlignment && apiKey) {
      captions = await tryTranscribeAlign({
        wavBytes,
        narration: scene.narration,
        durationSec: voiceDurationSec,
        emphasisWords: scene.emphasisWords,
        startOffsetSec: voiceStartOffsetSec,
        apiKey: apiKey.trim(),
        fetchImpl,
        timeoutMs,
      });
    }
    if (!captions) {
      captions = alignCaptionWordsToDuration(
        scene.narration,
        voiceDurationSec,
        scene.emphasisWords,
        voiceStartOffsetSec,
      );
    }

    // Stretch scene duration cleanly & quantize up to exact frame boundary (zero A/V drift!)
    const requiredSec = voiceStartOffsetSec + voiceDurationSec + env.breathingTailSec;
    const minSec = Math.max(env.minSceneSec, requiredSec);
    const sceneFrames = Math.max(1, Math.ceil(minSec * fps));
    const exactSceneSec = round3(sceneFrames / fps);

    updatedScenes[idx] = {
      ...scene,
      durationSec: exactSceneSec,
      voiceAudioSrc,
      voiceDurationSec,
      voiceStartOffsetSec,
      captions,
    };
  };

  // Bounded-concurrency worker pool
  let nextIdx = 0;
  const workers = Array.from({ length: Math.min(concurrency, storyboard.scenes.length) }, async () => {
    while (nextIdx < storyboard.scenes.length) {
      const current = nextIdx++;
      await processScene(storyboard.scenes[current], current);
    }
  });
  await Promise.all(workers);

  const totalFrames = updatedScenes.reduce(
    (acc, s) => acc + Math.max(1, Math.round(s.durationSec * fps)),
    0,
  );
  const totalDurationSec = round3(totalFrames / fps);

  return {
    ...storyboard,
    narratorVoice: {
      ...storyboard.narratorVoice,
      speaker: HYPE_ANALYST_SPEAKER,
      prebuiltVoice: HYPE_ANALYST_VOICE,
    },
    scenes: updatedScenes,
    totalDurationSec,
    totalFrames,
    voicedByAi: anyVoicedByAi,
  };
}
