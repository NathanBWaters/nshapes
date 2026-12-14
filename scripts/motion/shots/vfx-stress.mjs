/** 1,000,000-damage collision/bounce stress & multi-weapon variety showcase shots (/dev/fx). */
import { studio } from '../shot-kit.mjs';

const ROWS = [
  [
    'vfx-1m-stress',
    'fx-stress-1m-bounce',
    '1,000,000-damage 8-weapon hyper-cascade with 4-wall screen-edge bouncing & particle collision (effects studio)',
    { maxFrames: 120, frames: 100 },
  ],
  [
    'vfx-weapon-variety-a',
    'fx-weapon-variety-quad-a',
    '4-corner side-by-side weapon variety showcase A: Glass Sword (TL), Piñata (TR), Flint Spark (BL), Ice Block (BR)',
    { maxFrames: 96, frames: 76 },
  ],
  [
    'vfx-weapon-variety-b',
    'fx-weapon-variety-quad-b',
    '4-corner side-by-side weapon variety showcase B: Prismatic Ray (TL), Chaos Shard (TR), Fortune Favor (BL), Devil Bargain (BR)',
    { maxFrames: 96, frames: 76 },
  ],
];

export default Object.fromEntries(ROWS.map(([id, chip, about, extra]) => [id, studio(id, chip, about, extra)]));
