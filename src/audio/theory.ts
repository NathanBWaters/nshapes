/**
 * The music theory the score runs on. Pure: no audio, fully tested.
 *
 * Everything the game plays (the tune, a weapon's riff, a coin, a jackpot) is
 * written in SCALE DEGREES, not notes. A degree is resolved against the key
 * and mode the band is in at that moment, so every sound is always in tune
 * with the music, whatever state the fight is in.
 */

import { fnv1a32 } from '@/utils/prng';
import type { ModeName } from './types';

export type { ModeName };

/** Semitones of each scale degree above the tonic */
export const MODES: Record<ModeName, number[]> = {
  lydian: [0, 2, 4, 6, 7, 9, 11],
  ionian: [0, 2, 4, 5, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
};

/** Brightest to darkest. Losing hearts walks the tune down this list; an evolution walks it up. */
export const BRIGHTNESS: ModeName[] = ['lydian', 'ionian', 'mixolydian', 'dorian', 'aeolian'];

/** `steps` darker (positive) or brighter (negative), stopping at the ends. */
export const shade = (mode: ModeName, steps: number): ModeName => {
  const i = BRIGHTNESS.indexOf(mode) + Math.round(steps);
  return BRIGHTNESS[Math.max(0, Math.min(BRIGHTNESS.length - 1, i))];
};

/** Semitones above the tonic of any degree (negative and beyond-the-octave degrees wrap by octaves). */
export const degreeToSemis = (mode: ModeName, degree: number): number => {
  const d = Math.round(degree);
  const octave = Math.floor(d / 7);
  return MODES[mode][((d % 7) + 7) % 7] + 12 * octave;
};

export const midiToFreq = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

/** MIDI note of `degree` in `octave` (octave 4 holds middle C when the key is C). */
export const degreeToMidi = (mode: ModeName, key: number, degree: number, octave: number): number =>
  12 * (octave + 1) + key + degreeToSemis(mode, degree);

export const degreeToFreq = (mode: ModeName, key: number, degree: number, octave: number): number =>
  midiToFreq(degreeToMidi(mode, key, degree, octave));

/** The rung a combo of `combo` Sets rings (1 Set = the tonic), capped three octaves up. */
export const LADDER_TOP = 14;
export const ladderRung = (combo: number): number => Math.max(0, Math.min(LADDER_TOP, Math.round(combo) - 1));

/** Time of the first grid line at or after `earliest`, for a grid of `gridDur` seconds that has a line at `origin`. */
export const nextGridTime = (earliest: number, origin: number, gridDur: number): number => {
  if (gridDur <= 0) return earliest;
  const n = Math.ceil((earliest - origin) / gridDur - 1e-9);
  return origin + n * gridDur;
};

/** A small, stable hash of a string (FNV-1a): the same weapon always gets the same voice. */
export const hashOf = fnv1a32;
