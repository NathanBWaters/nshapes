/**
 * Zero-allocation O(N) Uniform Spatial Hash Collision & 4-Wall Ricochet Physics Solver.
 *
 * Uses generation-stamped flat Int32Arrays (O(1) clear per frame) with an explicit
 * `MAX_NEIGHBORS_PER_PARTICLE = 8` guard so even 1,500+ particles spawning on the same
 * pixel on a 1,000,000-damage hit NEVER degrade to O(N^2).
 *
 * Tactile paper-in-air collision physics:
 * - Collisions only ever change VELOCITY, scaled by the step's dt. Moving a particle's position to part an
 *   overlap costs the same pixels per frame at any speed, so at 0.1x bullet-time it outran the flight itself
 *   and crowded paper shivered back and forth.
 * - A knock is one mass-weighted ricochet (heavy card shards send light sparks spinning) and then a cooldown,
 *   so a piece in a crowd commits to its new heading instead of being struck again every frame.
 * - Pieces ignore each other while a burst is still leaving its card (everything starts on the same spot)
 * - Deterministic 4-wall viewport bounce with per-weapon restitution
 */
import { FLAG_COLLIDABLE, SOA_CAPACITY, type SoaParticlePool } from './soaPool';

const GRID_SHIFT = 6; // 64 cells wide/tall
const GRID_DIM = 1 << GRID_SHIFT; // 64
const GRID_MASK = GRID_DIM - 1; // 63
const GRID_CELLS = GRID_DIM * GRID_DIM; // 4096
const CELL_SIZE = 28;
const INV_CELL_SIZE = 1 / CELL_SIZE;

/** Hard cap on pair checks per particle so dense bursts stay strictly O(N). */
const MAX_NEIGHBORS_PER_PARTICLE = 8;

/** Sim-ms after spawning before a piece can touch another: a burst fans out cleanly before it can jostle. */
export const COLLISION_SPAWN_GRACE_MS = 15;
/** Sim-ms between two knocks on the same piece. */
export const KNOCK_COOLDOWN_MS = 200;
/** Overlapping pieces drift apart at a speed that would clear the overlap in about this long: a crowded burst
 *  opens under its own pressure. Slower than this and mega-swarms stay stacked in clumps. */
const SEPARATION_TIME_SEC = 0.02;
/** How quickly (1/s) a pair eases toward that drift speed. */
const SEPARATION_RATE = 45;

export class PaperCollisionGrid {
  private readonly cellHead = new Int32Array(GRID_CELLS);
  private readonly cellStamp = new Int32Array(GRID_CELLS);
  private readonly nextInCell = new Int32Array(SOA_CAPACITY);
  private readonly partCellX = new Int16Array(SOA_CAPACITY);
  private readonly partCellY = new Int16Array(SOA_CAPACITY);
  private readonly collidableList = new Int32Array(SOA_CAPACITY);
  private generation = 0;

  /**
   * Resolve pairwise mid-air collisions among active collidable particles in `pool`.
   * Returns number of collisions resolved (for telemetry/tests). Zero heap allocations.
   */
  public resolveCollisions(pool: SoaParticlePool, dtMs: number): number {
    const n = pool.count;
    if (n < 2 || !(dtMs > 0)) return 0;
    const ease = 1 - Math.exp(-SEPARATION_RATE * dtMs * 0.001);

    // O(1) generation-stamped grid clear (handles wrap-around cleanly)
    let gen = (this.generation + 1) | 0;
    if (gen <= 0) {
      this.cellStamp.fill(0);
      gen = 1;
    }
    this.generation = gen;

    const px = pool.x;
    const py = pool.y;
    const pvx = pool.vx;
    const pvy = pool.vy;
    const pSize = pool.size;
    const pRest = pool.restitution;
    const pSpin = pool.spin;
    const pPhaseSpeed = pool.phaseSpeed;
    const pLift = pool.liftHeight;
    const pFlags = pool.flags;
    const pDelay = pool.delayMs;
    const pAge = pool.ageMs;
    const pKnock = pool.knockCooldownMs;

    const cellHead = this.cellHead;
    const cellStamp = this.cellStamp;
    const nextInCell = this.nextInCell;
    const partCellX = this.partCellX;
    const partCellY = this.partCellY;
    const collidableList = this.collidableList;

    // Pass 1: Insert all active, non-delayed collidable particles into spatial grid (O(N))
    let activeCount = 0;
    for (let i = 0; i < n; i++) {
      if ((pFlags[i] & FLAG_COLLIDABLE) === 0 || pDelay[i] > 0 || pAge[i] < COLLISION_SPAWN_GRACE_MS) continue;
      const cx = Math.floor(px[i] * INV_CELL_SIZE);
      const cy = Math.floor(py[i] * INV_CELL_SIZE);
      const cellIdx = ((cy & GRID_MASK) << GRID_SHIFT) | (cx & GRID_MASK);
      partCellX[i] = cx;
      partCellY[i] = cy;

      if (cellStamp[cellIdx] !== gen) {
        cellStamp[cellIdx] = gen;
        cellHead[cellIdx] = i;
        nextInCell[i] = -1;
      } else {
        nextInCell[i] = cellHead[cellIdx];
        cellHead[cellIdx] = i;
      }
      collidableList[activeCount] = i;
      activeCount += 1;
    }

    if (activeCount < 2) return 0;

    let collisions = 0;

    // Pass 2: Check half-neighborhood (same cell j < i + 4 forward neighbor cells) so each pair is checked <= once
    for (let k = 0; k < activeCount; k++) {
      const i = collidableList[k];
      const xi = px[i];
      const yi = py[i];
      const ri = pSize[i] * 0.72;
      const cx = partCellX[i];
      const cy = partCellY[i];
      let checked = 0;

      // 5 half-neighborhood offsets: (0,0), (1,0), (-1,1), (0,1), (1,1)
      for (let dir = 0; dir < 5 && checked < MAX_NEIGHBORS_PER_PARTICLE; dir++) {
        let ncx = cx;
        let ncy = cy;
        if (dir === 1) { ncx = cx + 1; }
        else if (dir === 2) { ncx = cx - 1; ncy = cy + 1; }
        else if (dir === 3) { ncy = cy + 1; }
        else if (dir === 4) { ncx = cx + 1; ncy = cy + 1; }

        const cellIdx = ((ncy & GRID_MASK) << GRID_SHIFT) | (ncx & GRID_MASK);
        if (cellStamp[cellIdx] !== gen) continue;

        let j = dir === 0 ? nextInCell[i] : cellHead[cellIdx];
        while (j !== -1 && checked < MAX_NEIGHBORS_PER_PARTICLE) {
          checked += 1;
          const dx = px[j] - xi;
          const dy = py[j] - yi;
          const minDist = ri + pSize[j] * 0.72;
          const distSq = dx * dx + dy * dy;

          if (distSq < minDist * minDist && distSq > 0.01) {
            const dist = Math.sqrt(distSq);
            const invDist = 1 / dist;
            const nx = dx * invDist;
            const ny = dy * invDist;

            // Relative velocity along contact normal
            const rvx = pvx[j] - pvx[i];
            const rvy = pvy[j] - pvy[i];
            const velAlongNormal = rvx * nx + rvy * ny;

            // Mass proportional to area (card-shards noticeably heavier than sparks)
            const si = pSize[i];
            const sj = pSize[j];
            const invMi = 1 / (si * si + 4);
            const invMj = 1 / (sj * sj + 4);
            const invMassSum = invMi + invMj;

            if (velAlongNormal < 0 && pKnock[i] <= 0 && pKnock[j] <= 0) {
              // One crisp ricochet
              const e = (pRest[i] + pRest[j]) * 0.46; // gentle paper bounce feel
              const impulse = (-(1 + e) * velAlongNormal) / invMassSum;
              const ix = impulse * nx;
              const iy = impulse * ny;

              pvx[i] -= ix * invMi;
              pvy[i] -= iy * invMi;
              pvx[j] += ix * invMj;
              pvy[j] += iy * invMj;

              // Paper flutter & 3D tumble kick on mid-air clip!
              const tangential = rvx * -ny + rvy * nx;
              const spinKick = Math.max(-6, Math.min(6, tangential * 0.018));
              pSpin[i] = Math.max(-18, Math.min(18, pSpin[i] + spinKick));
              pSpin[j] = Math.max(-18, Math.min(18, pSpin[j] - spinKick));
              pPhaseSpeed[i] = Math.min(24, pPhaseSpeed[i] + 1.8);
              pPhaseSpeed[j] = Math.min(24, pPhaseSpeed[j] + 1.8);
              pLift[i] = Math.min(2.2, pLift[i] + 0.35);
              pLift[j] = Math.min(2.2, pLift[j] + 0.35);

              pKnock[i] = KNOCK_COOLDOWN_MS;
              pKnock[j] = KNOCK_COOLDOWN_MS;
              collisions += 1;
            } else {
              // Still overlapping: steer apart smoothly, so the path bends and never steps sideways
              const partSpeed = (minDist - dist) / SEPARATION_TIME_SEC;
              if (velAlongNormal < partSpeed) {
                const push = ((partSpeed - velAlongNormal) * ease) / invMassSum;
                pvx[i] -= nx * push * invMi;
                pvy[i] -= ny * push * invMi;
                pvx[j] += nx * push * invMj;
                pvy[j] += ny * push * invMj;
              }
            }
          }
          j = nextInCell[j];
        }
      }
    }

    return collisions;
  }
}

/**
 * Deterministic 4-wall viewport bounce for slot `i` in `pool` (zero allocations).
 * Respects per-particle `restitution`, adds crisp paper spin flip + 3D tumble kick.
 */
export function applyViewportBounce(
  pool: SoaParticlePool,
  i: number,
  viewportW: number,
  viewportH: number,
): boolean {
  const bounces = pool.bouncesLeft[i];
  if (bounces <= 0 || viewportW <= 0 || viewportH <= 0) return false;

  const rawMargin = pool.size[i] * 0.5;
  const margin = rawMargin < 6 ? 6 : rawMargin > 18 ? 18 : rawMargin;
  const e = pool.restitution[i];
  const ex = e > 0 ? e : 0.8;
  const eyTop = ex * 0.95;
  const eyBot = ex * 0.9;

  let bounced = false;
  let x = pool.x[i];
  let y = pool.y[i];
  let vx = pool.vx[i];
  let vy = pool.vy[i];

  if (x < margin && vx < 0) {
    x = margin;
    vx = -vx * ex;
    bounced = true;
  } else if (x > viewportW - margin && vx > 0) {
    x = viewportW - margin;
    vx = -vx * ex;
    bounced = true;
  }

  if (y < margin && vy < 0) {
    y = margin;
    vy = -vy * eyTop;
    bounced = true;
  } else if (y > viewportH - margin && vy > 0) {
    y = viewportH - margin;
    vy = -vy * eyBot;
    bounced = true;
  }

  if (bounced) {
    pool.x[i] = x;
    pool.y[i] = y;
    pool.vx[i] = vx;
    pool.vy[i] = vy;
    pool.spin[i] = Math.max(-20, Math.min(20, -pool.spin[i] * 1.25));
    pool.phaseSpeed[i] = Math.min(26, pool.phaseSpeed[i] + 3.2);
    pool.liftHeight[i] = 0.65; // tightens shadow briefly on impact before springing back
    pool.bouncesLeft[i] = bounces - 1;
  }
  return bounced;
}
