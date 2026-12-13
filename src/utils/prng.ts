/**
 * Deterministic pure-JS FNV-1a hashing, Mulberry32 PRNG, and unambiguous code alphabet.
 * Zero React Native / Node dependencies so all game engines, audio theory, and analytics share identical bit math.
 */

export const UNAMBIGUOUS_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Unsigned 32-bit FNV-1a string hash. */
export const fnv1a32 = (input: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

/** Single pure Mulberry32 step returning `[0, 2^32 - 1]` and the next state. */
export const mulberry32Step = (state: number): { value: number; state: number } => {
  const nextState = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return { value: (t ^ (t >>> 14)) >>> 0, state: nextState };
};

/** Stateful Mulberry32 generator returning floats in `[0, 1)`. */
export const createMulberry32 = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
