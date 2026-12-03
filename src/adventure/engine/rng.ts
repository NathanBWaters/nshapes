/** Tiny deterministic RNG (mulberry32). State is a plain number so it lives in reducer state. */
import { mulberry32Step } from '@/utils/prng';

export interface Rng {
  next(): number;
  pick<T>(arr: readonly T[]): T;
  shuffle<T>(arr: readonly T[]): T[];
  readonly state: number;
}

export const createRng = (seed: number): Rng => {
  let s = seed >>> 0;
  const next = () => {
    const step = mulberry32Step(s);
    s = step.state;
    return step.value / 4294967296;
  };
  const rng: Rng = {
    next,
    pick: <T,>(arr: readonly T[]) => arr[Math.floor(next() * arr.length)],
    shuffle: <T,>(arr: readonly T[]) => {
      const out = [...arr];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    get state() {
      return s;
    },
  };
  return rng;
};

export const randomSeed = (): number => Math.floor(Math.random() * 2 ** 31);
