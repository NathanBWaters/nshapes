/**
 * Who dealt the damage of a floor. One answer, for the win screen, the Build page, the Damage page and the end.
 *
 * `fight.sourceDamage` gives a whole hit to whoever threw it, so an item that doubles your Sets would never be thanked:
 * the Set would get all of it. The fight tells every hit as a sum (`story.ts`), and here that sum is paid out: what an
 * item, a weapon or the hero added to somebody else's hit is theirs, everything else belongs to whoever made the hit.
 * Nothing is lost and nothing counts twice: the shares always add up to the damage of the floor.
 */
import type { ChainStep, LabFightState, LabRunState } from './types';

export interface Credit { ref: string; damage: number }

const HELPERS = ['weapon:', 'relic:', 'union:', 'fighter:'] as const;
const canHelp = (ref: string): boolean => HELPERS.some(kind => ref.startsWith(kind));

/** One hit, paid out. What the foe took off is taken off everybody alike. */
export const creditsOf = (step: Pick<ChainStep, 'sourceRef' | 'damageDelta' | 'story'>): Credit[] => {
  const { sourceRef: owner, damageDelta: hit, story } = step;
  if (hit <= 0) return [];
  if (!story) return [{ ref: owner, damage: hit }];
  const helped = new Map<string, number>();
  let raised = story.from, was = story.from;
  for (const { ref, to } of story.boosts) {
    const more = to - was;
    was = to;
    if (more <= 0) continue;
    raised += more;
    if (ref !== owner && canHelp(ref)) helped.set(ref, (helped.get(ref) ?? 0) + more);
  }
  if (raised <= 0) return [{ ref: owner, damage: hit }];
  const credits = [...helped].map(([ref, more]): Credit => ({ ref, damage: Math.floor((more / raised) * hit) })).filter(c => c.damage > 0);
  const own = hit - credits.reduce((sum, c) => sum + c.damage, 0);
  return own > 0 ? [{ ref: owner, damage: own }, ...credits] : credits;
};

/** Two weapons in one are one weapon: everything either half does is the pair's. */
export const seatRef = (run: Pick<LabRunState, 'weaponSlots'>, ref: string): string => {
  if (!ref.startsWith('union:') && !ref.startsWith('weapon:')) return ref;
  const id = ref.slice(ref.indexOf(':') + 1);
  const slots = run.weaponSlots ?? [];
  if (ref.startsWith('weapon:') && slots.some(s => s.id === id)) return ref;
  const pair = slots.find(s => (ref.startsWith('union:') ? s.unionId === id : s.unionPartnerId === id));
  return pair ? `weapon:${pair.id}` : ref;
};

/** What everybody dealt on this floor. It starts from the plain tally, so a Set whose story is gone still counts. */
export const dealtBy = (run: Pick<LabRunState, 'weaponSlots'>, fight: Pick<LabFightState, 'sourceDamage' | 'matchHistory'>): Record<string, number> => {
  const dealt: Record<string, number> = {};
  const give = (ref: string, damage: number) => {
    const seat = seatRef(run, ref);
    dealt[seat] = (dealt[seat] ?? 0) + damage;
  };
  for (const [ref, damage] of Object.entries(fight.sourceDamage)) give(ref, damage);
  for (const set of fight.matchHistory) {
    for (const step of set.steps) {
      if (!step.story) continue;
      for (const { ref, damage } of creditsOf(step)) {
        if (ref === step.sourceRef) continue;
        give(ref, damage);
        give(step.sourceRef, -damage);
      }
    }
  }
  return Object.fromEntries(Object.entries(dealt).filter(([, damage]) => damage > 0));
};

/** Your weapons and items that dealt the most on the last floor, the best one first. The hero and plain Sets are not items. */
export const bestItems = (run: Pick<LabRunState, 'lastFloorSourceDamage'>, max = 3): Credit[] =>
  Object.entries(run.lastFloorSourceDamage ?? {})
    .filter(([ref, damage]) => damage > 0 && (ref.startsWith('weapon:') || ref.startsWith('relic:')))
    .map(([ref, damage]) => ({ ref, damage: Math.round(damage) }))
    .sort((a, b) => b.damage - a.damage || a.ref.localeCompare(b.ref))
    .slice(0, max);
