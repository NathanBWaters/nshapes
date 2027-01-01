/**
 * One Set in which an item does what its card says, to be played on a small board behind the "?" of that item.
 *
 * Nobody draws these. The real engine plays quiet Sets with the item, and with a partner when the item needs one (a Fire
 * item needs a Fire), and the clearest one is kept. So an explanation can never show something the game does not do.
 * Which one is the clearest takes a long look, so that is done once (`npm run scenes:write`) and only the way to it is
 * kept (`itemScenes.json`): the engine plays it again when somebody asks.
 */
import type { AttributeName, Card } from '@/types';
import { CARD_MARK_IDS, CARD_MARKS, type CardMarkId, LINK_LOOK, type MarkLook, POWER_LOOK, SPOT_MARKS, SPOT_STAMPS, type SpotMarkId } from '@/components/cardMarks';
import { boardViewOf } from './boardView';
import { LAB_RELIC_MAP, LAB_SHOP_CRAFT_MAP, LAB_WEAPON_MAP, LAB_WEAPON_UNIONS } from './catalog';
import { projectCardToActiveTraits } from './deckEngine';
import { createNeutralLabRun, findValidLabSets, resolveLabMatch, startLabFloor } from './engine';
import { LAB_CRAFT_BULLETS, LAB_RELIC_BULLETS, LAB_UNION_BULLETS, LAB_WEAPON_BULLETS, LAB_WEAPON_EVO_B_BULLETS, LAB_WEAPON_EVO_BULLETS } from './itemBullets';
import recipes from './itemScenes.json';
import { missOf } from './missSheet';
import { tellChain } from './story';
import type { ChainStep, LabBullets, LabCard, LabDeckCard, LabFightState, LabRunState, LabWordId } from './types';

export interface ItemScene {
  ref: SceneRef;
  /** The board as it stands, and the three cards somebody is about to pick. */
  before: LabFightState;
  /** Who plays it: what you own decides which spots of the board are pointed out. */
  run: LabRunState;
  pick: readonly Card[];
  /** The Set's own hit first, then what the item did. */
  beats: readonly ChainStep[];
  after: LabFightState;
  afterRun: LabRunState;
  /** Weapons that stand beside the item because it needs what they make. */
  helpers: readonly string[];
}

/** `weapon:<id>`, `weapon:<id>:A`, `union:<id>`, `relic:<id>` or `craft:<id>`. */
export type SceneRef = string;

interface Setup { weapons: readonly string[]; relics: readonly string[]; deck?: Partial<LabDeckCard>; slots?: LabRunState['weaponSlots']; branch?: Record<string, 'A' | 'B'>; spot?: number; well?: boolean; links?: number; hurt?: number; thin?: number }

/** Who makes the thing that an item waits for. */
const MAKES: Partial<Record<LabWordId, Partial<Setup>>> = {
  fire: { weapons: ['flint-spark'] }, blast: { weapons: ['blast-powder'] }, laser: { weapons: ['prismatic-ray'] }, ricochet: { weapons: ['chaos-shard'] },
  echo: { weapons: ['echo-stone'] }, links: { weapons: ['link-stone'] }, marks: { weapons: ['magnet'] }, crit: { weapons: ['keen-dagger'] }, shields: { weapons: ['aegis-ward'] },
  growing: { weapons: ['greedy-chest'] }, mine: { weapons: ['proximity-mine'] }, pinata: { weapons: ['pinata'] },
  sticky: { deck: { stickyCharges: 2 } }, holo: { deck: { holo: true } }, glass: { deck: { material: 'glass' } }, steel: { deck: { material: 'steel' } },
};

/** What an item needs around it that its words do not tell: a hurt hero, a strong spot, something that grows. */
const NEEDS: Readonly<Record<string, Partial<Setup>>> = {
  'omega-anvil': { spot: 20 }, 'living-mountain': { spot: 20 }, 'pressure-cooker': { weapons: ['trash-compactor'] },
  'blood-pact': { hurt: 4 }, 'medic-pouch': { hurt: 2 }, 'link-mender': { hurt: 2, weapons: ['link-stone'] }, 'heart-siphon': { hurt: 2, weapons: ['keen-dagger'] },
  'slim-deck-blade': { thin: 10 }, 'gilded-deck': { deck: { holo: true } }, 'iron-bamboo': { weapons: ['blast-powder'] },
  'miracle-fertilizer': { weapons: ['bonsai-sapling'] }, 'harvest-scythe': { weapons: ['bonsai-sapling'] },
};

/** What a craft does to some cards of the deck, and the name its effect has in a chain. */
const CRAFTED: Readonly<Record<string, { card?: Partial<LabDeckCard>; refs: readonly string[]; spot?: number; well?: boolean; links?: number; /** For a card that says nothing in the chain: it is in the Set. */ in?: (c: Card) => boolean }>> = {
  'craft-glass-6': { card: { material: 'glass' }, refs: ['card:glass'] },
  'craft-gold-4': { card: { material: 'gold' }, refs: ['card:gold'] },
  'craft-gold-card': { card: { bonusMoney: 20 }, refs: ['card:pays'] },
  'craft-sticky-7': { card: { stickyCharges: 2 }, refs: ['card:sticky'], in: c => (c.health ?? 1) > 1 },
  'craft-wild-2': { card: { wildMask: { shape: true } }, refs: ['card:wild'], in: c => Boolean((c as LabCard).wildMask) },
  'craft-steel-2': { card: { material: 'steel' }, refs: ['card:steel'] },
  'craft-oil-3': { card: { stamps: ['oil'] }, refs: ['card:oil'] },
  'craft-powder-3': { card: { stamps: ['powder'] }, refs: ['card:mine'] },
  'craft-prism-3': { card: { stamps: ['prism'] }, refs: ['card:prism'] },
  'craft-mirror-3': { card: { stamps: ['mirror'] }, refs: ['card:copy'] },
  'craft-time-3': { card: { stamps: ['time_crystal'] }, refs: ['card:clock'] },
  'craft-retrigger': { card: { retriggerCount: 1 }, refs: ['card:replay'] },
  'craft-tile-power': { refs: ['card:spots'], spot: 20 },
  'craft-echo-well': { refs: ['card:replay'], well: true },
  'craft-links-2': { refs: ['card:links'], links: 2 },
  'craft-mark-6': { card: { marked: true } as Partial<LabDeckCard>, refs: ['card:mark'] },
};

/** What the item's own card says. */
const bulletsOf = (ref: SceneRef): LabBullets | undefined => {
  const [kind, id, branch] = ref.split(':');
  return (kind === 'weapon' ? (branch === 'A' ? LAB_WEAPON_EVO_BULLETS : branch === 'B' ? LAB_WEAPON_EVO_B_BULLETS : LAB_WEAPON_BULLETS)
    : kind === 'union' ? LAB_UNION_BULLETS : kind === 'craft' ? LAB_CRAFT_BULLETS : LAB_RELIC_BULLETS)[id];
};
const NAMED: readonly (readonly [RegExp, CardMarkId])[] = [
  [/Holo/, 'holo'], [/Marked/, 'target'], [/Sticky/, 'sticky'], [/Glass/, 'glass'], [/Wild/, 'wild'], [/Piñata/, 'pinata'], [/Chest/, 'chest'], [/tree/, 'tree'],
];
/** "Match a Holo card": then there is one in the Set that is shown. */
export const markWanted = (ref: SceneRef): CardMarkId | null => {
  const when = bulletsOf(ref)?.when ?? '';
  return /^(Match|Clear|Break|For each Marked|A Glass)/.test(when) ? NAMED.find(([word]) => word.test(when))?.[1] ?? null : null;
};

interface Asked { refs: readonly string[]; setups: Setup[]; in?: (c: Card) => boolean }
const parse = (ref: SceneRef): Asked | null => {
  const [kind, id, branch] = ref.split(':');
  if (kind === 'weapon') {
    if (!LAB_WEAPON_MAP.has(id)) return null;
    const weapons = id === 'understudy' ? ['blast-powder', id] : [id];
    return { refs: [`weapon:${id}`], setups: [{ weapons, relics: [], ...(branch ? { branch: { [id]: branch as 'A' | 'B' } } : null) }] };
  }
  if (kind === 'union') {
    const u = LAB_WEAPON_UNIONS.find(x => x.id === id);
    if (!u) return null;
    return {
      refs: [`union:${id}`, `weapon:${id}`, `weapon:${u.parentA}`, `weapon:${u.parentB}`],
      setups: [{ weapons: [u.parentA, u.parentB], relics: [], slots: [{ uid: 'u', id: u.parentA, unionPartnerId: u.parentB, unionId: u.id, unionName: u.name }] }],
    };
  }
  if (kind === 'craft') {
    const made = CRAFTED[id];
    if (!LAB_SHOP_CRAFT_MAP.has(id) || !made) return null;
    return { refs: made.refs, setups: [{ weapons: [], relics: [], deck: made.card, spot: made.spot, well: made.well, links: made.links }], in: made.in };
  }
  if (kind !== 'relic' || !LAB_RELIC_MAP.has(id)) return null;
  const makers = (LAB_RELIC_BULLETS[id]?.words ?? []).flatMap(w => MAKES[w] ?? []);
  const alone: Setup = { weapons: [], relics: [id], ...NEEDS[id] };
  if (NEEDS[id]) return { refs: [`relic:${id}`], setups: [alone] };
  const helped = makers.map((m): Setup => ({ ...alone, weapons: m.weapons ?? [], deck: m.deck }));
  const all: Setup = { ...alone, weapons: [...new Set(makers.flatMap(m => m.weapons ?? []))], deck: Object.assign({}, ...makers.map(m => m.deck)) };
  return { refs: [`relic:${id}`], setups: [alone, ...helped, ...(makers.length > 1 ? [all] : [])] };
};

const QUIET_FOE = 9e6;
const TWO_TRAITS: readonly AttributeName[] = ['color', 'shape'];
const open = (setup: Setup, seed: number, allTraits: boolean): { run: LabRunState; fight: LabFightState } => {
  const base = createNeutralLabRun(seed, { difficulty: 'standard', coreWeapons: setup.weapons });
  const run: LabRunState = {
    ...base, floor: allTraits ? 4 : 1, relics: [...setup.relics], coins: 60,
    ...(setup.slots ? { weaponSlots: setup.slots } : null),
    ...(setup.branch ? { evolvedWeapons: Object.keys(setup.branch), evolvedBranches: setup.branch, weaponSlots: base.weaponSlots?.map(s => (setup.branch?.[s.id] ? { ...s, evolvedBranch: setup.branch[s.id] } : s)) } : null),
    ...(setup.deck && Object.keys(setup.deck).length ? { deck: base.deck?.map((c, i) => (i % 4 === 0 ? { ...c, ...setup.deck } : c)) } : null),
    ...(setup.links ? { attrs: { ...base.attrs, startingLinks: setup.links } } : null),
    ...(setup.spot ? { slotPower: base.slotPower.map((p, i) => (i === 4 ? setup.spot! : p)) } : null),
    ...(setup.hurt ? { hearts: Math.max(1, base.maxHearts - setup.hurt) } : null),
    ...(setup.thin ? { deck: base.deck?.slice(setup.thin) } : null),
    ...(setup.well ? { boardSlotStamps: Array.from({ length: 18 }, (_, i) => (i === 4 ? 'echo_well' as const : 'none' as const)) } : null),
  };
  const started = startLabFloor(run);
  const traits = allTraits ? started.fight.activeAttributes : [...TWO_TRAITS];
  // A trait that does not count is not seen either, as in a fight.
  const board = started.fight.board.map(c => projectCardToActiveTraits(c, traits));
  return { run: started.run, fight: calm({ ...started.fight, board, activeAttributes: traits, baseAttributes: traits }) };
};
/** What the foe does to a card, and the shiny card of a floor's start. They would be taken for the item's doing. */
const unfoed = (c: LabCard): LabCard => {
  if (!c.isGleam && !c.isGleamCard && !c.isCrystalLocked && !c.frozen && !c.isTrapBomb && !c.isTrapSpike && !c.isBrainCard) return c;
  const { isGleam, isGleamCard, isCrystalLocked, crystalHitsLeft, frozen, isTrapBomb, isTrapSpike, isBrainCard, locked, ...rest } = c;
  return rest;
};
/** No foe that fights back, no chest, no clock: only the cards and the item. */
const calm = (f: LabFightState): LabFightState => ({ ...f, board: f.board.map(unfoed), foeHp: QUIET_FOE, foeMaxHp: QUIET_FOE, timeLeftMs: 60_000, hiddenChestSlot: null });

const MAX_BEATS = 5;
const isMine = (s: ChainStep, refs: readonly string[]): boolean => refs.includes(s.sourceRef);
/** A price is on the card in red already. The demo is for what the item gives. */
const isGift = (s: ChainStep): boolean => !s.bad;

const weigh = (steps: readonly ChainStep[], refs: readonly string[], pick: ReadonlySet<number>): number => {
  const mine = steps.filter(s => isMine(s, refs) && isGift(s));
  if (!mine.length) return -1;
  const others = steps.length - mine.length;
  const shows = mine.some(s => s.affectedSlots.some(i => !pick.has(i)));
  const pays = mine.some(s => s.damageDelta > 0 || s.coinsDelta > 0 || (s.gains?.length ?? 0) > 0);
  const again = mine.length - once(mine).length;
  return 20 - again * 3 + (shows ? 8 : 0) + (pays ? 10 : 0) + Math.min(3, mine.length) * 2 - others - Math.max(0, mine.length - MAX_BEATS) * 2;
};

/** The same effect twice is one thing to read, not two. */
const once = (steps: readonly ChainStep[]): ChainStep[] => steps.filter((s, i) => steps.findIndex(x => x.causeText === s.causeText && x.vfx === s.vfx) === i);
/** A card that the Shop has changed. */
const isCrafted = (c: LabCard): boolean => Boolean((c.material && c.material !== 'paper') || c.stamps?.length || c.bonusMoney || c.retriggerCount || c.wildMask || (c.stickyCharges ?? 0) > 1);

/** Where a scene is found again: all traits or two, which setup, which seed, after how many Sets, which Set. */
export type SceneRecipe = readonly [traits: 0 | 1, setup: number, seed: number, sets: number, pick: number];

const SETS = 8, TRIES = 12, GOOD_ENOUGH = 36;

/** The line of a Link can only be seen when there is a card between its two ends. */
const seesLink = (f: LabFightState, pick: readonly Card[]): boolean => f.connections.length === 1 && f.connections.some(l => {
  const [a, b] = [l.positionA, l.positionB];
  const far = Math.max(Math.abs(Math.floor(a / 3) - Math.floor(b / 3)), Math.abs((a % 3) - (b % 3))) > 1;
  return far && [a, b].filter(i => pick.some(c => c.id === f.board[i]?.id)).length === 1;
});

/** One changed card in the Set, so the demo shows what the card says and not three times that. Steel lies beside it. */
const showsOne = (ref: SceneRef, pick: readonly Card[], board: readonly Card[]): boolean =>
  ref === 'craft:craft-steel-2' ? board.filter(isCrafted).length === 1 : pick.filter(isCrafted).length === 1;

/** Plays one game for the item and hands out every Set that could be shown. */
const play = (ref: SceneRef, asked: Asked, [traits, setupAt, seed]: readonly [0 | 1, number, number], look: (score: number, scene: () => ItemScene, recipe: SceneRecipe) => boolean, only?: readonly [number, number]): void => {
  const setup = asked.setups[setupAt];
  if (!setup) return;
  const wants = markWanted(ref);
  let { run, fight } = open(setup, seed * 97, traits === 1);
  for (let n = 0; n <= (only?.[0] ?? SETS - 1); n++) {
    const now = calm({ ...fight, elapsedMs: fight.elapsedMs + (seed % 2 ? 4200 : 6500) });
    const sets: Card[][] = findValidLabSets(now.board, now.activeAttributes, { limit: TRIES });
    let next: ReturnType<typeof resolveLabMatch> | null = null;
    for (let i = 0; i < sets.length; i++) {
      const pick = sets[i];
      const wanted = !only || (only[0] === n && only[1] === i);
      if (!wanted && next) continue;
      const res = resolveLabMatch(run, now, pick);
      if (!res.valid) continue;
      next ??= res;
      if (!wanted) continue;
      const told = tellChain(res.steps);
      // Two cards of this kind in one Set say nothing that one does not. A wild card has to be needed.
      const score = asked.in ? (pick.filter(asked.in).length === 1 && (ref !== 'craft:craft-wild-2' || missOf(pick, now.activeAttributes)) ? GOOD_ENOUGH : 0)
        : weigh(told, asked.refs, new Set(pick.map(c => now.board.findIndex(b => b.id === c.id)))) + (seesLink(now, pick) ? 4 : 0);
      if (score <= 0 || (wants && !now.board.some(c => CARD_MARKS[wants].on(c) && pick.some(p => p.id === c.id))) || (setup.deck && ref.startsWith('craft:') && !showsOne(ref, pick, now.board))) continue;
      const playing = run;
      const scene = (): ItemScene => {
        const core = told.find(s => s.sourceRef === 'board' && s.damageDelta > 0);
        return { ref, before: now, run: playing, pick, beats: [...(core && !isMine(core, asked.refs) ? [core] : []), ...once(told.filter(s => isMine(s, asked.refs) && isGift(s))).slice(0, MAX_BEATS)], after: calm(res.fight), afterRun: res.run, helpers: setup.slots ? [] : setup.weapons.filter(w => !ref.startsWith(`weapon:${w}`)) };
      };
      if (look(score, scene, [traits, setupAt, seed, n, i])) return;
    }
    if (!next) return;
    run = next.run;
    fight = next.fight;
  }
};

/** Looks through many games for the clearest one. `npm run scenes:write` does it for every item, with patience. */
export const searchItemScene = (ref: SceneRef, seeds = 10, patient = false): { recipe: SceneRecipe; scene: ItemScene } | null => {
  const asked = parse(ref);
  if (!asked) return null;
  let best = null as { score: number; recipe: SceneRecipe; scene: () => ItemScene } | null;
  for (const traits of [0, 1] as const) {
    for (let setup = 0; setup < asked.setups.length; setup++) {
      for (let seed = 1; seed <= seeds; seed++) {
        play(ref, asked, [traits, setup, seed], (score, scene, recipe) => {
          if (score > (best?.score ?? 0)) best = { score, recipe, scene };
          return !patient && score >= GOOD_ENOUGH;
        });
        if (best && !patient && best.score >= GOOD_ENOUGH) return { recipe: best.recipe, scene: best.scene() };
      }
      if (best) return { recipe: best.recipe, scene: best.scene() };
    }
  }
  return null;
};

/** A scene from its recipe. Null when the game has changed and the item does nothing there any more. */
export const sceneFrom = (ref: SceneRef, [traits, setup, seed, n, i]: SceneRecipe): ItemScene | null => {
  const asked = parse(ref);
  let found = null as ItemScene | null;
  if (asked) play(ref, asked, [traits, setup, seed], (_, scene) => { found = scene(); return true; }, [n, i]);
  return found;
};

const RECIPES = recipes as unknown as Readonly<Record<SceneRef, SceneRecipe>>;
/** The item at work, or null for one that does nothing on a board (the Shop, Luck, a second life). */
export const itemScene = (ref: SceneRef): ItemScene | null => (RECIPES[ref] ? sceneFrom(ref, RECIPES[ref]) ?? searchItemScene(ref)?.scene ?? null : null);

/** What lies on these cards. A Chest holds coins too, and that is not what you look for. */
const marksOn = (cards: readonly LabCard[]): CardMarkId[] => {
  const ids = CARD_MARK_IDS.filter(id => cards.some(CARD_MARKS[id].on));
  return ids.length > 1 ? ids.filter(id => id !== 'coins') : ids;
};
/** Things that grow while you leave them alone. */
const GROWS: ReadonlySet<CardMarkId> = new Set(['chest', 'egg', 'tree', 'nest', 'chrysalis']);
const both = (ids: readonly CardMarkId[]): string => ids.map(id => CARD_MARKS[id].one).join(' and ');

export interface SceneLook {
  /** Drawn in front of the first words, as on the board. */
  looks: readonly MarkLook[];
  /** What is on the cards of the Set. */
  inSet: readonly CardMarkId[];
  /** While the board lies there. */
  first: string;
  /** While the three cards are picked. */
  picks: string;
}
/** What there is to see before the Set is made: the mark on a card, the spot or the line that the item is about. */
export const sceneLook = ({ ref, before, run, pick }: Pick<ItemScene, 'ref' | 'before' | 'run' | 'pick'>): SceneLook => {
  const view = boardViewOf(run, before);
  const words = bulletsOf(ref)?.words ?? [];
  const isPicked = (c: LabCard | undefined): boolean => Boolean(c && pick.some(p => p.id === c.id));
  const inSet = marksOn(before.board.filter(isPicked)).slice(0, 2);
  const left = marksOn(before.board.filter(c => !isPicked(c))).filter(id => id !== 'coins' && !inSet.includes(id));
  const grows = left.filter(id => GROWS.has(id)).slice(0, 1);
  const set = 'You pick 3 cards: a Set';
  const picks = inSet.length ? `${set} with ${both(inSet)}!` : grows.length ? `You pick 3 cards and leave ${both(grows)}.` : `${set}!`;
  const spot: SpotMarkId | null = view.usedSlots?.length ? 'used' : view.againSlots?.length ? 'again' : view.hotSlot != null ? 'hot' : view.showBestSpot ? 'best' : null;
  if (spot) return { looks: [SPOT_MARKS[spot]], inSet, first: `${SPOT_MARKS[spot].says}.`, picks };
  const marks = inSet.length ? inSet : grows.length ? grows : left.slice(0, 2);
  if (marks.length) return { looks: marks.map(id => CARD_MARKS[id]), inSet, first: `This is ${both(marks)}.`, picks };
  if (before.boardSlotStamps?.includes('echo_well')) return { looks: [SPOT_STAMPS.echo_well], inSet, first: 'This spot counts your Set again.', picks };
  if (words.includes('links') && before.connections.length) {
    const tied = before.connections.some(l => isPicked(before.board[l.positionA]) || isPicked(before.board[l.positionB]));
    return { looks: [LINK_LOOK], inSet, first: 'This line is a Link. It ties 2 cards.', picks: tied ? `${set} with a Link!` : picks };
  }
  if (words.includes('slot_power') && before.board.some((c, i) => isPicked(c) && Math.round(before.slotPower[i] ?? 0) > 0)) return { looks: [POWER_LOOK], inSet, first: 'This spot has extra damage.', picks };
  return { looks: [], inSet, first: 'Here is a board.', picks };
};

const plain = (n: number): string => Math.round(n).toLocaleString('en-US');
const EASED: Readonly<Record<string, string>> = { shape: 'Shape', color: 'Color', number: 'Count', shading: 'Shading' };
/** What a beat says under the board: the engine's own words, without the name of the item you are reading about. */
export const sayBeat = (s: ChainStep): string => {
  if (/^Replay \d/.test(s.causeText)) return `The Set counts again: +${plain(s.damageDelta)} damage!`;
  if (s.kind === 'echo' && s.sourceRef !== 'board' && /Set$|Different$|Bolt$|^Rainbow/.test(s.causeText)) return `A free extra Set: +${plain(s.damageDelta)} damage!`;
  if (s.sourceRef === 'board') return `Your Set: ${plain(s.damageDelta)} damage`;
  if (/^CRIT ×/.test(s.causeText)) return `A lucky hit! ${s.causeText.slice(5).replace(/!+$/, '')} damage`;
  if (s.kind === 'boost') {
    const say = s.say ?? s.badge;
    return /^CRIT/.test(say) ? `A lucky hit! ${say.slice(5)} damage` : /^[+×][\d.,]+$/.test(say) ? `${say} damage!` : say;
  }
  const eased = /^Eased (\w+) for (\d+) Sets/.exec(s.causeText);
  if (eased) return `${EASED[eased[1]] ?? 'One trait'} does not count for ${eased[2]} Sets!`;
  const said = s.causeText.replace(/^[^:!→]{2,28}: /, '').replace(/REPLAY ×\d+!+/, 'The Set plays again!').replace(/CLIMB!/g, 'damage all climb!').replace(/HINT/g, 'Hint').replace(/Crit/g, 'lucky hit')
    .replace(/\b1 (card|Link|Mark|Twin|Shield|bolt)s\b/g, '1 $1').replace(/^1 fast Sets in a row/, '1 fast Set').replace(/!!+/g, '!');
  const words = said.charAt(0).toUpperCase() + said.slice(1);
  return s.damageDelta > 0 && !/damage|×|%/.test(words) ? `${words.replace(/[!.]+$/, '')}: +${plain(s.damageDelta)} damage!` : words;
};
