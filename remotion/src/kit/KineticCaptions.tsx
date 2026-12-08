import React, { useMemo } from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { WordCaption } from '@/director/storyboardSchema';
import { FONTS, PALETTE, SAFE, SAFE_W, SPRINGS } from './tokens';

export interface KineticCaptionsProps {
  /** Word-level captions (timestamps in seconds relative to current scene start). */
  captions?: readonly WordCaption[];
  /** Fallback narration text if captions array is omitted. */
  fallbackText?: string;
  /** Fallback emphasis words when synthesizing captions from `fallbackText`. */
  emphasisWords?: readonly string[];
  /** Offset (seconds) when narration starts inside the scene. */
  startOffsetSec?: number;
  /** Scene duration in seconds (for fallback distribution). */
  sceneDurationSec?: number;
}

const MAX_WORDS_PER_CHUNK = 5;
const MAX_CHARS_PER_CHUNK = 34;

function synthesizeFallbackCaptions(
  text: string,
  startOffsetSec: number,
  sceneDurationSec: number,
  emphasisWords: readonly string[],
): WordCaption[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const emphSet = new Set(emphasisWords.map((w) => w.toLowerCase().replace(/[^a-z0-9.!]/g, '')));
  const speakSpan = Math.max(0.8, sceneDurationSec - startOffsetSec - 0.35);
  const step = speakSpan / words.length;
  return words.map((word, idx) => {
    const clean = word.toLowerCase().replace(/[^a-z0-9.!]/g, '');
    return {
      word,
      startSec: startOffsetSec + idx * step,
      endSec: startOffsetSec + (idx + 1) * step,
      emphasis: emphSet.has(clean) || /[0-9]/.test(word) || word.includes('!!'),
    };
  });
}

function chunkCaptions(words: readonly WordCaption[]): WordCaption[][] {
  const chunks: WordCaption[][] = [];
  let cur: WordCaption[] = [];
  let charCount = 0;

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const nextLen = charCount + (cur.length > 0 ? 1 : 0) + w.word.length;
    if (
      cur.length >= MAX_WORDS_PER_CHUNK ||
      (cur.length >= 2 && nextLen > MAX_CHARS_PER_CHUNK)
    ) {
      chunks.push(cur);
      cur = [w];
      charCount = w.word.length;
    } else {
      cur.push(w);
      charCount = nextLen;
    }
    if (/[.!?]$/.test(w.word) && cur.length >= 2) {
      chunks.push(cur);
      cur = [];
      charCount = 0;
    }
  }
  if (cur.length > 0) chunks.push(cur);
  return chunks;
}

/**
 * TikTok / Reels / Shorts Kinetic Captions locked cleanly above the bottom safe zone (`bottom: 350px`).
 * Renders crisp rolling 4–5 word chunks in a Deep Onyx comic plate with bold white ink + active
 * word popping `1.18×` in Action Yellow (`#FFDE00`).
 */
export const KineticCaptions: React.FC<KineticCaptionsProps> = ({
  captions,
  fallbackText,
  emphasisWords = [],
  startOffsetSec = 0.15,
  sceneDurationSec = 4,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tSec = frame / fps;

  const words = useMemo(() => {
    if (captions && captions.length > 0) return captions;
    if (fallbackText) {
      return synthesizeFallbackCaptions(fallbackText, startOffsetSec, sceneDurationSec, emphasisWords);
    }
    return [];
  }, [captions, fallbackText, startOffsetSec, sceneDurationSec, emphasisWords]);

  const chunks = useMemo(() => chunkCaptions(words), [words]);

  if (chunks.length === 0) return null;

  // Find active chunk for current time `tSec`
  let activeChunkIdx = -1;
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    const cStart = c[0].startSec;
    const cEnd = c[c.length - 1].endSec;
    const nextStart = i + 1 < chunks.length ? chunks[i + 1][0].startSec : cEnd + 0.65;
    if (tSec >= cStart - 0.08 && tSec < Math.max(cEnd + 0.25, nextStart - 0.05)) {
      activeChunkIdx = i;
      break;
    }
  }
  // Keep final chunk gracefully visible briefly if narration just finished
  if (activeChunkIdx === -1) {
    const firstStart = chunks[0][0].startSec;
    const lastEnd = chunks[chunks.length - 1][chunks[chunks.length - 1].length - 1].endSec;
    if (tSec >= lastEnd && tSec <= lastEnd + 0.85) {
      activeChunkIdx = chunks.length - 1;
    } else if (tSec < firstStart) {
      return null;
    } else {
      return null;
    }
  }

  const chunk = chunks[activeChunkIdx];
  const chunkStartFrame = Math.max(0, Math.round(chunk[0].startSec * fps));
  const chunkPop = spring({
    frame: Math.max(0, frame - chunkStartFrame),
    fps,
    config: SPRINGS.pop,
  });

  return (
    <div
      style={{
        position: 'absolute',
        left: SAFE.left,
        width: SAFE_W,
        bottom: SAFE.bottom + 14,
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 90,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          display: 'inline-flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'baseline',
          gap: '10px 18px',
          maxWidth: SAFE_W - 12,
          padding: '18px 28px',
          borderRadius: 22,
          backgroundColor: 'rgba(18, 18, 18, 0.92)',
          border: `4px solid ${PALETTE.slateCharcoal}`,
          borderBottomWidth: 8,
          boxShadow: '0 14px 32px rgba(0, 0, 0, 0.52), 0 0 0 2px rgba(255,253,247,0.14)',
          transform: `scale(${(0.92 + chunkPop * 0.08).toFixed(3)})`,
        }}
      >
        {chunk.map((w, idx) => {
          const isActive = tSec >= w.startSec - 0.03 && tSec <= w.endSec + 0.08;
          const isPast = tSec > w.endSec + 0.08;
          const wordStartFrame = Math.round(w.startSec * fps);
          const wordPop = isActive
            ? spring({
                frame: Math.max(0, frame - wordStartFrame),
                fps,
                config: SPRINGS.cardTap,
              })
            : 0;

          const scale = isActive ? 1 + wordPop * (w.emphasis ? 0.12 : 0.08) : 1;
          const color = isActive
            ? PALETTE.actionYellow
            : w.emphasis
              ? '#FFE966'
              : isPast
                ? 'rgba(255, 253, 247, 0.88)'
                : PALETTE.canvasWhite;

          return (
            <span
              key={`${activeChunkIdx}-${idx}`}
              style={{
                display: 'inline-block',
                padding: '0 3px',
                fontFamily: FONTS.display,
                fontWeight: 900,
                fontSize: w.emphasis ? 42 : 38,
                lineHeight: 1.15,
                color,
                letterSpacing: '-0.015em',
                WebkitTextStroke: `2.5px ${PALETTE.deepOnyx}`,
                paintOrder: 'stroke fill',
                textShadow: isActive
                  ? '0 4px 16px rgba(255, 222, 0, 0.45)'
                  : '0 3px 0 rgba(0, 0, 0, 0.65)',
                transform: `scale(${scale.toFixed(3)}) translateY(${isActive ? (-wordPop * 4).toFixed(1) : '0'}px)`,
              }}
            >
              {w.word}
            </span>
          );
        })}
      </div>
    </div>
  );
};
