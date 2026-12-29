/**
 * Who did what in a Set, so the fight can show it.
 *
 * The engine works a Set out in one go: 12, plus the spots, times the traits, times the hero, times five items. Told as
 * one number that is a riddle. So the engine also writes down the parts (`StoryPart`), in the order they count, and
 * `tellChain` turns one hit into beats: 12, +20, ×2, ×1.75, CRIT, each with the picture of whoever did it.
 * Nothing here changes a number: the beats of a hit always add up to that hit.
 */
import type { IconName } from '@/components/Icon';
import type { CharacterName } from '@/types';
import { getLabFighterPassive, LAB_ATTR_MAP, LAB_RELIC_MAP, LAB_WEAPON_MAP, LAB_WEAPON_UNIONS, LAB_ENEMY_ABILITY_MAP } from './catalog';
import type { ChainStep, LabBoost, LabEnemyAbilityId, LabFightState, LabRunState } from './types';

/** One reason a hit is worth what it is. `add` counts before `mult`. */
export interface StoryPart { ref: string; add?: number; mult?: number; say?: string }

export interface Who { name: string; icon: IconName; accent: string; does?: string }

/** Things on the board that do something by themselves. Their ref is `card:<key>`. */
const CARDS = {
  rainbow: { name: 'Rainbow Set', icon: LAB_ATTR_MAP.rainbow.icon, accent: '#C026D3', does: 'Three different colors deal more damage' },
  different: { name: 'Nothing the same', icon: LAB_ATTR_MAP.prism.icon, accent: '#7C3AED', does: 'A Set with nothing the same deals more damage' },
  same: { name: 'Three identical cards', icon: LAB_ATTR_MAP.clones.icon, accent: '#0E7490', does: 'Three identical cards deal more damage' },
  count: { name: 'Traits that count', icon: 'delapouite/stack', accent: '#1D4ED8', does: 'The more traits count, the more a Set is worth' },
  spots: { name: 'Spot damage', icon: LAB_ATTR_MAP.slot_power.icon, accent: '#B45309', does: 'The numbers above the cards you picked' },
  power: { name: 'Damage on the cards', icon: 'lorc/fist', accent: '#9A3412', does: 'The extra damage written on your cards' },
  grown: { name: 'Damage you grew', icon: 'lorc/fist', accent: '#9A3412', does: 'Damage you grew on this climb' },
  bonus: { name: 'Bonus damage', icon: 'delapouite/upgrade', accent: '#C2410C', does: 'Bonus damage your items gave you for good' },
  hint: { name: 'You used a Hint', icon: 'lorc/light-bulb', accent: '#A16207', does: 'A Set you were shown is worth less' },
  wild: { name: 'Wild card', icon: 'delapouite/card-joker', accent: '#7C3AED', does: 'A Wild card in the Set makes it worth less' },
  glass: { name: 'Glass card', icon: 'lorc/shattered-glass', accent: '#0891B2', does: 'Glass cards deal more, and can break' },
  steel: { name: 'Steel cards on the board', icon: 'lorc/anvil', accent: '#475569', does: 'Steel cards that stay on the board raise your damage' },
  gold: { name: 'Gold card', icon: 'delapouite/two-coins', accent: '#A16207', does: 'Gold cards pay double coins' },
  holo: { name: 'Holo card', icon: LAB_ATTR_MAP.holo.icon, accent: '#A21CAF', does: 'Holo cards deal more damage' },
  crit: { name: 'Crit', icon: LAB_ATTR_MAP.crit.icon, accent: '#D97706', does: 'A lucky hit that deals much more' },
  replay: { name: 'Replay', icon: 'lorc/echo-ripples', accent: '#4F46E5', does: 'The Set counts one more time' },
  oil: { name: 'Oil card', icon: 'lorc/flame-tunnel', accent: '#DC2626', does: 'An Oil card sets cards on fire' },
  mine: { name: 'Mine card', icon: 'lorc/bright-explosion', accent: '#EA580C', does: 'A Mine card blows up' },
  prism: { name: 'Prism card', icon: 'delapouite/prism', accent: '#0284C7', does: 'A Prism card fires a Laser' },
  copy: { name: 'Copy card', icon: 'lorc/mirror-mirror', accent: '#0E7490', does: 'A Copy card copies itself over another card' },
  sticky: { name: 'Sticky card', icon: 'delapouite/sticky-boot', accent: '#B45309', does: 'A Sticky card stays on the board for one more Set' },
  pays: { name: 'Coins on the card', icon: 'delapouite/two-coins', accent: '#A16207', does: 'Coins written on your cards' },
  crystal: { name: 'Crystal', icon: 'lorc/shattered-glass', accent: '#0284C7', does: 'A broken crystal hurts the foe' },
  purse: { name: 'Your coins are back', icon: 'delapouite/two-coins', accent: '#CA8A04', does: 'The foe gives your coins back' },
  trap: { name: 'Trap beaten', icon: 'lorc/guillotine', accent: '#DC2626', does: 'You beat the trap' },
  traits: { name: 'New traits', icon: 'delapouite/prism', accent: '#7C3AED', does: 'Other traits count now' },
  clock: { name: 'Clock card', icon: 'lorc/hourglass', accent: '#0284C7', does: 'A Clock card gives you more time' },
  shiny: { name: 'Shiny card', icon: 'delapouite/coins-pile', accent: '#A16207', does: 'A Shiny card pays coins' },
  links: { name: 'Links', icon: 'lorc/linked-rings', accent: '#0D9488', does: 'Linked cards hit together' },
} as const satisfies Record<string, Who>;

export type StoryCard = keyof typeof CARDS;
export const STORY_CARDS = Object.keys(CARDS) as StoryCard[];

const UNIONS = new Map(LAB_WEAPON_UNIONS.map(u => [u.id, u]));

/** The name, picture and colour the player knows somebody by: always the ones of the card in the Shop. */
export const whoIs = (ref: string): Who | null => {
  const at = ref.indexOf(':');
  const [kind, id] = [ref.slice(0, at), ref.slice(at + 1)];
  if (kind === 'card') return (CARDS as Record<string, Who>)[id] ?? null;
  if (kind === 'fighter') { const p = getLabFighterPassive(id as CharacterName); return { name: id, icon: p.icon, accent: p.accent }; }
  const def = kind === 'relic' ? LAB_RELIC_MAP.get(id) : kind === 'weapon' ? LAB_WEAPON_MAP.get(id) : kind === 'union' ? UNIONS.get(id) : kind === 'foe' ? LAB_ENEMY_ABILITY_MAP[id as LabEnemyAbilityId] : undefined;
  return def ? { name: def.name, icon: def.icon, accent: def.accent } : null;
};

const times = (mult: number): string => `×${Math.round(mult * 100) / 100}`;
/** What somebody did, as short as it goes. A price is told as what it takes away. */
const sayPart = (p: StoryPart): string => p.say ?? (p.mult === undefined ? `+${Math.round(p.add ?? 0).toLocaleString('en-US')}` : p.mult < 1 ? `−${Math.round((1 - p.mult) * 100)}%` : times(p.mult));

/** Prices before gifts, so the number always goes up at the end. A crit and then the foe have the last word. */
const rank = (p: StoryPart): number =>
  p.ref.startsWith('foe:') ? 5 : p.say?.includes('CRIT') ? 4 : p.mult === undefined ? (p.add === undefined ? 3.5 : 0) : p.mult < 1 ? 1 : p.ref === 'card:count' ? 2 : 3;

/** The parts of a hit as beats. The last one lands exactly on what the hit deals. */
export const storyOf = (base: number, parts: readonly StoryPart[], end: number): ChainStep['story'] => {
  const told = parts.filter(p => (p.say !== undefined && p.add === undefined && p.mult === undefined) || (p.add ?? 0) > 0 || (p.mult !== undefined && Math.abs(p.mult - 1) > 0.001)).sort((a, b) => rank(a) - rank(b));
  if (told.length === 0) return undefined;
  let worth = base;
  const worths = told.map(p => (worth = p.mult === undefined ? worth + (p.add ?? 0) : worth * p.mult));
  const scale = worth > 0 ? end / worth : 1;
  return {
    from: Math.round(base * scale),
    boosts: told.map((p, i): LabBoost => ({ ref: p.ref, say: sayPart(p), to: i === told.length - 1 ? end : Math.round(worths[i] * scale), ...((p.mult ?? 1) < 1 ? { bad: true as const } : {}) })),
  };
};

/** The damage that reaches the foe on this beat. While a hit is still being added up, that is nothing. */
export const landsOf = (step: Pick<ChainStep, 'damageDelta' | 'lands'>): number => step.lands ?? step.damageDelta;

/** Every hit that has a story, told beat by beat. All other steps stay as they are. */
export const tellChain = (steps: readonly ChainStep[]): ChainStep[] => steps.flatMap(step => {
  if (!step.story) return [step];
  const { from, boosts } = step.story;
  const { story: _story, isCrit: _crit, isSuperCrit: _super, ...plain } = step;
  const crits = boosts.some(b => b.say.includes('CRIT'));
  return [
    { ...plain, ...(crits ? {} : { isCrit: step.isCrit, isSuperCrit: step.isSuperCrit }), kind: step.kind === 'crit' ? 'match' : step.kind, damageDelta: from, lands: 0 },
    ...boosts.map((b, i): ChainStep => {
      const who = whoIs(b.ref) ?? { name: step.sourceName, icon: step.icon, accent: step.accent };
      const last = i === boosts.length - 1;
      return {
        id: `${step.id}-b${i}`, kind: 'boost', sourceRef: b.ref, sourceName: who.name, icon: who.icon, accent: who.accent,
        causeText: `${who.name}: ${b.say}`, badge: b.say, say: b.say,
        damageDelta: b.to - (i === 0 ? from : boosts[i - 1].to), coinsDelta: 0,
        affectedSlots: step.affectedSlots, vfx: last ? step.vfx : 'ring', highlightAttr: step.highlightAttr, waveIndex: step.waveIndex,
        sound: b.bad ? 'price' : b.say.includes('oins') ? 'coin' : b.say.includes('CRIT') ? 'crit' : 'boost',
        ...(b.bad ? { bad: true as const } : {}),
        ...(b.say.includes('CRIT') ? { isCrit: true, isSuperCrit: step.isSuperCrit } : {}),
        ...(last ? { isCrit: step.isCrit, isSuperCrit: step.isSuperCrit } : {}),
        lands: last ? step.damageDelta : 0,
      };
    }),
  ];
});

// ─── Who gave the chance ─────────────────────────────────────────────────────

type Effect = 'blast' | 'laser' | 'bounce' | 'fire' | 'echo' | 'crit';

/** Everybody who raises the chance of an effect. */
const GIVERS: Record<Effect, readonly string[]> = {
  blast: ['weapon:blast-powder', 'weapon:trash-compactor', 'relic:powder-purse', 'relic:copper-coil', 'relic:cramped-dynamite', 'relic:bolt-surge', 'relic:jackpot-crown'],
  laser: ['weapon:prismatic-ray', 'relic:coin-beam', 'relic:prism-shard', 'relic:jackpot-crown'],
  bounce: ['weapon:chaos-shard', 'relic:bouncer-pin'],
  fire: ['weapon:flint-spark', 'relic:gilded-ember', 'relic:cramped-dynamite', 'relic:speed-sparks'],
  echo: ['weapon:echo-stone', 'fighter:Axolotl', 'relic:golden-catalyst', 'relic:bolt-surge', 'relic:immortal-bloom', 'relic:aegis-nova'],
  crit: ['weapon:keen-dagger', 'weapon:crossbow-sight', 'weapon:sniper-lens', 'relic:sharp-whetstone', 'relic:executioners-crown', 'relic:glass-lance', 'relic:heart-siphon', 'relic:crit-shrapnel', 'relic:crit-echo', 'relic:razor-links', 'relic:immortal-bloom', 'relic:blood-pact'],
};
/** When nobody owned gives the chance (it grew, or was a gift), whoever has most to do with it. */
const ELSE: Partial<Record<Effect, readonly string[]>> = {
  laser: ['weapon:prism-compass', 'weapon:mirror-splitter', 'relic:pure-optics-rig', 'fighter:Emperor Penguin'],
  bounce: ['relic:thunderhead', 'relic:super-ball'],
  fire: ['weapon:oil-canister', 'fighter:Ember Tiger'],
  echo: ['relic:lightning-tail', 'relic:crit-echo', 'relic:volatile-tethers', 'relic:smelters-echo'],
};

/** Who an effect of chance is shown under. Several items sharing one chance take turns, so all of them are seen at work. */
export const giverOf = (effect: Effect, nth: number, run: LabRunState, fight: LabFightState, owns: (weaponId: string) => boolean): string => {
  const has = (ref: string): boolean => {
    const id = ref.slice(ref.indexOf(':') + 1);
    if (ref.startsWith('weapon:')) return owns(id);
    if (ref.startsWith('fighter:')) return run.fighter === id;
    if (id === 'immortal-bloom' && run.hearts < run.maxHearts) return false;
    if (id === 'aegis-nova' && fight.shields <= 0) return false;
    if (id === 'blood-pact' && run.hearts >= 8) return false;
    if (id === 'razor-links' && fight.connections.length === 0) return false;
    if (id === 'speed-sparks' && fight.tempFireBonusPct <= 0) return false;
    return run.relics.includes(id);
  };
  const givers = GIVERS[effect].filter(has);
  return givers.length > 0 ? givers[nth % givers.length] : ELSE[effect]?.find(has) ?? (effect === 'crit' ? 'card:crit' : 'board');
};
