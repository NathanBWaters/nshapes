/** Tiny deterministic RNG (mulberry32). State is a plain number so it lives in reducer state. */

export interface Rng {
  next(): number;
  pick<T>(arr: readonly T[]): T;
  shuffle<T>(arr: readonly T[]): T[];
  readonly state: number;
}

export interface MutableRng extends Rng {
  state: number;
  reset(seed: number): void;
}

class Mulberry32Rng implements MutableRng {
  state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  reset(seed: number): void {
    this.state = seed >>> 0;
  }

  /** Bound arrow so callers can pass `rng.next` directly as a `() => number` callback. */
  next = (): number => {
    const s = (this.state + 0x6d2b79f5) >>> 0;
    this.state = s;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }

  shuffle<T>(arr: readonly T[]): T[] {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }
}

export const createRng = (seed: number): Rng => new Mulberry32Rng(seed);

export const createMutableRng = (seed: number): MutableRng => new Mulberry32Rng(seed);

export const randomSeed = (): number => Math.floor(Math.random() * 2 ** 31);
