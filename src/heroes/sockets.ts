import type { CharacterAppearanceDef, CharacterSockets } from '@/rig/types';
import { HERO_FACES } from './faces';
import { HERO_KITS } from './heroKits.generated';

const cache = new Map<string, CharacterSockets>();

/** Where things are worn on the painted body: read from the kit and the measured face, not guessed. */
export function paperSockets(character: CharacterAppearanceDef): CharacterSockets {
  const hit = cache.get(character.id);
  if (hit) return hit;
  const base = character.sockets, kit = HERO_KITS[character.id], face = HERO_FACES[character.id];
  const [l, r] = face.eyes, [hx, hy, hw] = kit.head.box, mid = hx + hw / 2;
  const made: CharacterSockets = {
    ...base,
    eyes: {
      ...base.eyes, x: (l.x + r.x) / 2, y: (l.y + r.y) / 2, eyeSpan: r.x - l.x, eyeRadius: Math.max(l.ry, r.ry),
      templeX: hx + 2, rightTempleX: hx + hw - 2, angle: (Math.atan2(r.y - l.y, r.x - l.x) * 180) / Math.PI,
    },
    hat: { ...base.hat, x: mid, y: hy + 1.2, bandWidth: Math.min(42, hw * 0.66) },
    handR: { ...base.handR, x: kit.armR.tip[0], y: kit.armR.tip[1] },
    mouth: { ...base.mouth, x: face.mouth.x, y: face.mouth.y },
  };
  cache.set(character.id, made);
  return made;
}
