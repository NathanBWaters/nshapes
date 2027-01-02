/**
 * One Match in which an item does what its card says, to be played on a small board behind the "?" of that item.
 *
 * Nobody draws these. The real engine plays quiet Matches with the item, and with a partner when the item needs one
 * (a Fire item needs a Fire), and the clearest one is kept. So an explanation can never show something the game does
 * not do. Which one is the clearest takes a long look, so that is done once (`npm run scenes:write`) and only the way
 * to it is kept (`itemScenes.json`): the engine plays it again when somebody asks.
 */
import type { AttributeName, Card, CharacterName, Color, Shape } from '@/types';
import {
  CARD_MARK_IDS, CARD_MARKS, type CardMarkId, HIDDEN_CHEST_LOOK, LINK_LOOK, type MarkLook,
  POWER_LOOK, SPOT_MARKS, SPOT_STAMPS, type SpotMarkId,
} from '@/components/cardMarks';
import { activateCrimsonDare, armLethalDareTrap, resolveCrimsonDareOnMatch, type LabCrimsonDareRuntimeState } from './bigBrainEngine';
import { boardViewOf } from './boardView';
import {
  LAB_CRIMSON_DARE_MAP, LAB_FIGHTER_PASSIVES, LAB_RELIC_MAP, LAB_SHOP_CRAFT_MAP, LAB_WEAPON_MAP,
} from './catalog';
import { createSeededDeckRng, projectCardToActiveTraits } from './deckEngine';
import {
  createLabRunForFighter, createNeutralLabRun, findValidLabSets, getLabWeaponEvoBranch, resolveLabMatch, startLabFloor,
  type LabFightRuntimeState,
} from './engine';
import { HERO } from './heroNumbers';
import {
  LAB_CRAFT_BULLETS, LAB_DARE_BULLETS, LAB_HERO_BULLETS, LAB_RELIC_BULLETS,
  LAB_WEAPON_BULLETS, LAB_WEAPON_EVO_B_BULLETS, LAB_WEAPON_EVO_BULLETS,
} from './itemBullets';
import { ITEM } from './itemNumbers';
import recipes from './itemScenes.json';
import { missOf } from './missSheet';
import { tellChain } from './story';
import type {
  ChainStep, CrimsonDareId, LabBullets, LabCard, LabDeckCard, LabDifficultyId, LabFightState, LabRequiredTrait,
  LabRunState, LabWordId,
} from './types';
import { WEAPON_UPGRADES } from './weaponUpgrades';

const FAST_S = HERO.foxFastMs / 1000;

/** Local MarkLooks kept pure-Node (no `.tsx` imports) matching `cardMarks.ts` visuals. */
const BOARD_LOOK: MarkLook = { icon: 'lorc/stone-block', bg: '#E2E8F0', border: '#334155', ink: '#1E293B' };
const MIRROR_SEAM_LOOK: MarkLook = { icon: 'lorc/mirror-mirror', bg: '#F3E8FF', border: '#7C3AED', ink: '#5B21B6' };
const TRAP_SPIKE_LOOK: MarkLook = { icon: 'lorc/claw-slashes', bg: '#FEE2E2', border: '#B42318', ink: '#991B1B' };

const tellWithRun = tellChain as (steps: readonly ChainStep[], run?: LabRunState) => ChainStep[];

export interface ItemScene {
  ref: SceneRef;
  /** The board as it stands, and the three cards somebody is about to pick. */
  before: LabFightState;
  /** Who plays it: what you own decides which spots of the board are pointed out. */
  run: LabRunState;
  pick: readonly Card[];
  /** The Match's own hit first, then what the item did. */
  beats: readonly ChainStep[];
  after: LabFightState;
  afterRun: LabRunState;
  /** Weapons or items that stand beside the item because it needs what they make. */
  helpers: readonly string[];
}

/** `weapon:<id>`, `weapon:<id>:A`, `weapon:<id>:B`, `relic:<id>`, `craft:<id>`, `dare:<id>`, or `hero:<fighter>`. */
export type SceneRef = string;

interface Setup {
  fighter?: CharacterName;
  weapons: readonly string[];
  relics: readonly string[];
  deck?: Partial<LabDeckCard>;
  /** Bulk deck override (first half of deck) for color/shape deck-shaping crafts. */
  deckBulk?: Partial<LabDeckCard>;
  /** Place exactly one Steel card on the opening board & deck (so Smelt Hammer shows a clean 1-Steel smelt). */
  singleSteel?: boolean;
  slots?: LabRunState['weaponSlots'];
  branch?: Record<string, 'A' | 'B'>;
  spot?: number;
  well?: boolean;
  links?: number;
  hurt?: number;
  /** Exact starting hearts override (e.g. 1 heart for revive relics). */
  hearts?: number;
  thin?: number;
  /** Floor number override (e.g. Floor 3 Elite for Boss Hunter). */
  floor?: number;
  difficulty?: LabDifficultyId;
  /** Keep the floor's Hidden Treasure Chest visible on the board. */
  keepChest?: boolean;
  /** Activate a Crimson Dare before starting the floor. */
  dare?: CrimsonDareId;
  /** Stamp one guaranteed-solvable Spike Trap card on the board. */
  spike?: boolean;
  /** Earned coins / bolt charge for threshold-gated scaling relics (e.g. powder-purse, bolt-surge). */
  earnedCoins?: number;
  boltCharge?: number;
  /** Override required traits passed to run trait planner (e.g. count-cadence needs color + number). */
  reqTraits?: readonly LabRequiredTrait[];
}

/** Who makes the thing that an item waits for. */
const MAKES: Partial<Record<LabWordId, Partial<Setup>>> = {
  fire: { weapons: ['flint-spark'] }, blast: { weapons: ['blast-powder'] }, laser: { weapons: ['prismatic-ray'] }, ricochet: { weapons: ['chaos-shard'] },
  echo: { weapons: ['echo-stone'] }, links: { weapons: ['link-stone'] }, marks: { weapons: ['magnet'] }, crit: { weapons: ['keen-dagger'] }, shields: { weapons: ['aegis-ward'] },
  growing: { weapons: ['greedy-chest'] }, mine: { weapons: ['proximity-mine'] }, pinata: { weapons: ['pinata'] },
  sticky: { deck: { stickyCharges: 2 } }, holo: { deck: { holo: true } }, glass: { deck: { material: 'glass' } }, steel: { deck: { material: 'steel' } },
};

/** What an item needs around it that its words do not tell: a hurt hero, a strong spot, an Elite foe, something that grows. */
const NEEDS: Readonly<Record<string, Partial<Setup>>> = {
  'omega-anvil': { spot: 20 }, 'living-mountain': { spot: 20 }, 'pressure-cooker': { weapons: ['trash-compactor'] },
  'blood-pact': { hurt: 4 }, 'devils-bargain': { hurt: 3 }, 'medic-pouch': { hurt: 2 },
  'link-mender': { hurt: 2, weapons: ['link-stone'] }, 'heart-siphon': { hurt: 2, weapons: ['keen-dagger'] },
  'slim-deck-blade': { thin: 10 }, 'gilded-deck': { deck: { holo: true } },
  'iron-bamboo': { weapons: ['blast-powder'] },
  'fourth-beat': { weapons: ['prismatic-ray'] },
  'count-cadence': { reqTraits: ['color', 'number'] },
  'storm-capacitor': { weapons: ['rally-horn'] },
  'smelt-hammer': { weapons: ['blast-powder'], singleSteel: true },
  'miracle-fertilizer': { weapons: ['bonsai-sapling'] }, 'harvest-scythe': { weapons: ['greedy-chest'] },
  'overheal-cannon': { relics: ['overheal-cannon', 'medic-pouch'] },
  'silver-bullet': { floor: 3 },
  'treasure-map': { keepChest: true },
  'dread-banner': { keepChest: true },
  'tardigrade-shell': { difficulty: 'challenging', spike: true },
  'phoenix-feather': { difficulty: 'challenging', hearts: 1, spike: true },
  'nine-lives': { difficulty: 'challenging', hearts: 1, spike: true },
  'chain-bounty': { weapons: ['magnet', 'crossbow-sight'] },
  'powder-purse': { earnedCoins: 180 },
  'coin-beam': { earnedCoins: 180 },
  'gilded-ember': { earnedCoins: 180 },
  'golden-catalyst': { earnedCoins: 400 },
  'bolt-surge': { boltCharge: 30 },

  // Promoted standalone combo relics (`relic:union-*`) needing a clean partner trigger or board fixture
  'union-nova-cannon': { weapons: ['prismatic-ray'] },
  'union-solar-refinery': { weapons: ['prismatic-ray'] },
  'union-streamer-pinata': { links: 2 },
  'union-sonic-boom': { weapons: ['echo-stone'] },
  'union-deadeye-scope': { weapons: ['magnet'] },
  'union-ironwood-grove': { weapons: ['bonsai-sapling'] },
  'union-chain-crater': { weapons: ['blast-powder'] },
  'union-dragon-forge': { weapons: ['flint-spark'] },
  'union-mirage-chorus': { weapons: ['echo-stone'] },
  'union-bulwark-anvil': { weapons: ['aegis-ward'] },
  'union-frostbite-shiv': { weapons: ['keen-dagger'] },
  'union-storm-magnet': { weapons: ['magnet'] },
  'union-confetti-keg': { weapons: ['blast-powder'] },
  'union-pinball-tether': { weapons: ['link-stone'] },
  'union-painted-pinata': { deck: { stickyCharges: 2 } },
};

/** Real-engine board demo setups for all 15 playable heroes. */
const HERO_SETUP: Readonly<Record<CharacterName, Partial<Setup>>> = {
  'Cairn Turtle': { weapons: [] },
  'Emperor Penguin': { weapons: [] },
  Axolotl: { weapons: [], hurt: 2 },
  Monkey: { weapons: [] },
  Panda: { weapons: [] },
  'Crafty Platypus': { weapons: ['chaos-shard'] },
  'March Hare': { weapons: [] },
  'Sleepy Sloth': { weapons: [] },
  'Plump Pig': { weapons: [] },
  'Bandit Raccoon': { weapons: ['card-lasso', 'wild-card'] },
  'Orange Tabby': { weapons: [] },
  'Sly Fox': { weapons: ['prismatic-ray'] },
  Corgi: { weapons: [] },
  'Ember Tiger': { weapons: [] },
  'Chill Capybara': { weapons: [] },
};

/** What a craft does to some cards of the deck, and the name its effect has in a chain. */
const CRAFTED: Readonly<Record<string, {
  card?: Partial<LabDeckCard>;
  bulk?: Partial<LabDeckCard>;
  weapons?: readonly string[];
  refs: readonly string[];
  spot?: number;
  well?: boolean;
  links?: number;
  /** For a card that says nothing in the chain: it is in the Match. */
  in?: (c: Card) => boolean;
  /** For a deck-shaping craft whose whole Match demonstrates the trait. */
  all?: (pick: readonly Card[], board: readonly Card[]) => boolean;
}>> = {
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
  'craft-tile-power': { refs: ['card:spots'], spot: ITEM.tileAnvil.damage },
  'craft-echo-well': { refs: ['card:replay'], well: true },
  'craft-links-2': { refs: ['card:links'], links: 2 },
  'craft-mark-6': { card: { marked: true }, weapons: ['magnet'], refs: ['weapon:magnet'] },
  'craft-repaint-8': {
    bulk: { color: 'red' },
    refs: [],
    all: (pick, board) => {
      const reds = board.filter(c => c.color === 'red').length;
      return pick.every(c => c.color === 'red') && reds >= 6 && reds < board.length;
    },
  },
  'craft-bolt-8': {
    bulk: { shape: 'squiggle' },
    refs: [],
    all: (pick, board) =>
      pick.every(c => c.shape === 'squiggle') &&
      new Set(pick.map(c => c.color)).size > 1 &&
      board.filter(c => c.shape === 'squiggle').length >= 6,
  },
};

/** What the item's own card says. */
const bulletsOf = (ref: SceneRef): LabBullets | undefined => {
  const [kind, id, branch] = ref.split(':');
  if (kind === 'hero') return LAB_HERO_BULLETS[id as CharacterName];
  return (kind === 'weapon' ? (branch === 'A' ? LAB_WEAPON_EVO_BULLETS : branch === 'B' ? LAB_WEAPON_EVO_B_BULLETS : LAB_WEAPON_BULLETS)
    : kind === 'craft' ? LAB_CRAFT_BULLETS
      : kind === 'dare' ? LAB_DARE_BULLETS
        : LAB_RELIC_BULLETS)[id];
};
const NAMED: readonly (readonly [RegExp, CardMarkId])[] = [
  [/Holo/, 'holo'], [/Marked/, 'target'], [/Sticky/, 'sticky'], [/Glass/, 'glass'], [/Wild/, 'wild'], [/Piñata/, 'pinata'], [/Chest/, 'chest'], [/tree/, 'tree'],
];
/** "Match a Holo card": then there is one in the Match that is shown. */
export const markWanted = (ref: SceneRef): CardMarkId | null => {
  if (ref.startsWith('dare:') || ref.startsWith('hero:')) return null;
  const when = bulletsOf(ref)?.when ?? '';
  return /^(Match|Clear|Break|For each Marked|A Glass)/.test(when) ? NAMED.find(([word]) => word.test(when))?.[1] ?? null : null;
};

interface Asked {
  refs: readonly string[];
  setups: Setup[];
  in?: (c: Card) => boolean;
  all?: (pick: readonly Card[], board: readonly Card[]) => boolean;
  allowBad?: boolean;
}

const parse = (ref: SceneRef): Asked | null => {
  const [kind, id, branch] = ref.split(':');
  if (kind === 'weapon') {
    if (!LAB_WEAPON_MAP.has(id)) return null;
    const weapons = id === 'understudy'
      ? (branch === 'A' ? ['blast-powder', id, 'flint-spark'] : branch === 'B' ? ['prismatic-ray', id] : ['blast-powder', id])
      : [id];
    const setup: Setup = {
      weapons,
      relics: [],
      ...(id === 'clone-mirror' && !branch ? { deck: { holo: true } } : null),
      ...(branch ? { branch: { [id]: branch as 'A' | 'B' } } : null),
    };
    return { refs: [`weapon:${id}`], setups: [setup] };
  }
  if (kind === 'craft') {
    const made = CRAFTED[id];
    if (!LAB_SHOP_CRAFT_MAP.has(id) || !made) return null;
    return {
      refs: made.refs,
      setups: [{ weapons: made.weapons ?? [], relics: [], deck: made.card, deckBulk: made.bulk, spot: made.spot, well: made.well, links: made.links }],
      in: made.in,
      all: made.all,
    };
  }
  if (kind === 'dare') {
    const d = LAB_CRIMSON_DARE_MAP.get(id as CrimsonDareId);
    if (!d) return null;
    const diff: LabDifficultyId = d.isTrap || d.minDifficulty !== 'standard' ? 'challenging' : 'standard';
    return {
      refs: ['card:trap', 'card:chest'],
      setups: [{ weapons: [], relics: [], difficulty: diff, dare: d.id }],
    };
  }
  if (kind === 'hero') {
    const fighter = id as CharacterName;
    if (!LAB_FIGHTER_PASSIVES.some(f => f.fighter === fighter)) return null;
    const hs = HERO_SETUP[fighter];
    if (!hs) return null;
    return {
      refs: [`fighter:${fighter}`],
      setups: [{ fighter, weapons: hs.weapons ?? [], relics: hs.relics ?? [], ...hs }],
    };
  }
  if (kind !== 'relic' || !LAB_RELIC_MAP.has(id)) return null;
  const makers = (LAB_RELIC_BULLETS[id]?.words ?? []).flatMap(w => MAKES[w] ?? []);
  const need = NEEDS[id];
  const alone: Setup = { weapons: [], relics: [id], ...need };
  if (need) return { refs: [`relic:${id}`], setups: [alone] };
  const helped = makers.map((m): Setup => ({ ...alone, weapons: m.weapons ?? [], deck: m.deck }));
  const all: Setup = { ...alone, weapons: [...new Set(makers.flatMap(m => m.weapons ?? []))], deck: Object.assign({}, ...makers.map(m => m.deck)) };
  return { refs: [`relic:${id}`], setups: [alone, ...helped, ...(makers.length > 1 ? [all] : [])], allowBad: id === 'midas-debt' };
};

const QUIET_FOE = 9e6;
const TWO_TRAITS: readonly AttributeName[] = ['color', 'shape'];

const open = (setup: Setup, seed: number, allTraits: boolean): { run: LabRunState; fight: LabFightState } => {
  const diff = setup.difficulty ?? 'standard';
  const coreWeapons = setup.slots ? setup.slots.map(s => s.id) : setup.weapons;
  // Ensure demos always deal colorful active traits (never monochrome 12-Orange Floor-1 or Floor-4 boards!).
  const extraRequiredTraits = setup.reqTraits ?? (['color', 'shape'] as const);
  const base = setup.fighter
    ? createLabRunForFighter(setup.fighter, seed, { difficulty: diff, extraRequiredTraits })
    : createNeutralLabRun(seed, { difficulty: diff, coreWeapons, extraRequiredTraits });
  let deck = base.deck;
  if (setup.thin && deck) deck = deck.slice(setup.thin);
  if (setup.deck && Object.keys(setup.deck).length && deck) {
    deck = deck.map((c, i) => (i % 4 === 0 ? { ...c, ...setup.deck } : c));
  }
  if (setup.deckBulk && Object.keys(setup.deckBulk).length && deck) {
    deck = deck.map((c, i) => (i % 2 === 0 ? { ...c, ...setup.deckBulk } : c));
  }
  const fighterWeaponsOverride = setup.fighter
    ? {
        weapons: [...setup.weapons],
        weaponSlots: setup.weapons.map((id, idx) => ({ uid: `slot-${idx}-${id}`, id })),
      }
    : null;
  let run: LabRunState = {
    ...base,
    ...fighterWeaponsOverride,
    floor: setup.floor ?? (allTraits ? 4 : 1),
    relics: [...setup.relics],
    coins: setup.fighter ? base.coins : 60,
    ...(deck ? { deck } : null),
    ...(setup.slots ? { weaponSlots: setup.slots } : null),
    ...(setup.branch
      ? {
          evolvedWeapons: Object.keys(setup.branch),
          evolvedBranches: setup.branch,
          weaponSlots: base.weaponSlots?.map(s => (setup.branch?.[s.id] ? { ...s, evolvedBranch: setup.branch[s.id] } : s)),
        }
      : null),
    ...(setup.links || setup.earnedCoins || setup.boltCharge
      ? {
          attrs: {
            ...base.attrs,
            ...(setup.links ? { startingLinks: setup.links } : null),
            ...(setup.earnedCoins ? { totalCoinsEarned: setup.earnedCoins } : null),
            ...(setup.boltCharge ? { boltCharge: setup.boltCharge } : null),
          },
        }
      : null),
    ...(setup.spot ? { slotPower: base.slotPower.map((p, i) => (i === 4 ? setup.spot! : p)) } : null),
    ...(setup.hurt ? { hearts: Math.max(1, base.maxHearts - setup.hurt) } : null),
    ...(setup.hearts !== undefined ? { hearts: setup.hearts } : null),
    ...(setup.well ? { boardSlotStamps: Array.from({ length: 18 }, (_, i) => (i === 4 ? 'echo_well' as const : 'none' as const)) } : null),
  };

  let dareRt: LabCrimsonDareRuntimeState | undefined;
  if (setup.dare) {
    const act = activateCrimsonDare({ ...run, coins: 200 }, setup.dare, diff);
    run = act.run;
    dareRt = act.dareRuntime;
  }

  const runForStart = dareRt ? ({ ...run, dareRuntime: dareRt } as LabRunState) : run;
  const started = startLabFloor(runForStart);
  let fight = started.fight;
  run = started.run;

  const traits = allTraits ? fight.activeAttributes : [...TWO_TRAITS];
  // A trait that does not count is not seen either, as in a fight.
  const board = fight.board.map(c => projectCardToActiveTraits(c, traits));
  fight = { ...fight, board, activeAttributes: traits, baseAttributes: traits };

  if (setup.singleSteel) {
    const valid = findValidLabSets(fight.board, fight.activeAttributes, { limit: 1 })[0];
    const usedIds = new Set(valid?.map(c => c.id) ?? []);
    const prefSlots = [4, 1, 3, 5, 7, 0, 2, 6, 8, 9, 10, 11];
    const steelSlot = prefSlots.find(idx => idx < fight.board.length && !usedIds.has(fight.board[idx].id));
    if (steelSlot !== undefined) {
      const target = fight.board[steelSlot];
      const deckId = target.deckCardId;
      const updatedBoard = fight.board.map((c, idx) => (idx === steelSlot ? { ...c, material: 'steel' as const } : c));
      const patchDeck = (d: LabDeckCard[] | undefined): LabDeckCard[] | undefined =>
        d?.map(dc => (dc.id === deckId ? { ...dc, material: 'steel' as const } : dc));
      const fRt = fight as LabFightRuntimeState;
      const updatedDeckState = fRt.deckState
        ? {
            ...fRt.deckState,
            deck: patchDeck(fRt.deckState.deck) ?? fRt.deckState.deck,
            drawPile: patchDeck(fRt.deckState.drawPile) ?? fRt.deckState.drawPile,
            discardPile: patchDeck(fRt.deckState.discardPile) ?? fRt.deckState.discardPile,
          }
        : undefined;
      fight = { ...fight, board: updatedBoard, ...(updatedDeckState ? { deckState: updatedDeckState } : null) } as LabFightState;
      if (run.deck) run = { ...run, deck: patchDeck(run.deck) };
    }
  }

  if (setup.dare) {
    const liveRt = (fight as LabFightState & { dareRuntime?: LabCrimsonDareRuntimeState }).dareRuntime ?? dareRt;
    if (setup.dare === 'guillotine_crown' || setup.dare === 'clockwork_snare') {
      const armed = armLethalDareTrap(fight, setup.dare, diff, createSeededDeckRng(seed + 13), run.fighter, liveRt, 0);
      fight = { ...armed.fight, dareRuntime: armed.dareRuntime } as LabFightState;
      run = { ...run, dareRuntime: armed.dareRuntime } as LabRunState;
    }
    const rtNow = (fight as LabFightState & { dareRuntime?: LabCrimsonDareRuntimeState }).dareRuntime;
    if (rtNow?.bombedChest) {
      const sec = Math.ceil(rtNow.bombedChest.fuseMs / 1000);
      fight = { ...fight, board: fight.board.map((c, idx) => (idx === rtNow.bombedChest!.slot || c.isBombedChest ? { ...c, bombCountdownSec: sec } : c)) };
    }
    if (rtNow?.lethalTrap) {
      const sec = Math.ceil(rtNow.lethalTrap.fuseMs / 1000);
      fight = {
        ...fight,
        board: fight.board.map((c, idx) => (
          idx === rtNow.lethalTrap!.slot
            ? { ...c, bombCountdownSec: sec, lethalTrapKind: rtNow.lethalTrap!.dareId }
            : c
        )),
      };
    }
  }

  if (setup.spike) {
    const valid = findValidLabSets(fight.board, fight.activeAttributes, { limit: 1 })[0];
    const targetId = valid?.[0]?.id;
    if (targetId) {
      fight = {
        ...fight,
        board: fight.board.map(c => (c.id === targetId ? { ...c, isTrapSpike: true } : c)),
      };
    }
  }

  const keepTraps = Boolean(setup.dare || setup.spike);
  return { run, fight: calm(fight, { keepChest: setup.keepChest, keepTraps }) };
};

/** What the foe does to a card, and the shiny card of a floor's start. They would be taken for the item's doing. */
const unfoed = (c: LabCard, keepTraps = false): LabCard => {
  if (keepTraps) {
    if (!c.isGleam && !c.isGleamCard && !c.isCrystalLocked && !c.frozen && !c.isBrainCard) return c;
    const { isGleam, isGleamCard, isCrystalLocked, crystalHitsLeft, frozen, isBrainCard, locked, ...rest } = c;
    return rest;
  }
  if (!c.isGleam && !c.isGleamCard && !c.isCrystalLocked && !c.frozen && !c.isTrapBomb && !c.isTrapSpike && !c.isBrainCard) return c;
  const { isGleam, isGleamCard, isCrystalLocked, crystalHitsLeft, frozen, isTrapBomb, isTrapSpike, isBrainCard, locked, ...rest } = c;
  return rest;
};

/** No foe that fights back, no clock: only the cards and the item. */
const calm = (f: LabFightState, opts?: { keepChest?: boolean; keepTraps?: boolean; keepClock?: boolean }): LabFightState => ({
  ...f,
  board: f.board.map(c => unfoed(c, opts?.keepTraps)),
  foeHp: QUIET_FOE,
  foeMaxHp: QUIET_FOE,
  timeLeftMs: opts?.keepClock ? f.timeLeftMs : 60_000,
  hiddenChestSlot: opts?.keepChest ? f.hiddenChestSlot : null,
});

const MAX_BEATS = 5;
const isMine = (s: ChainStep, refs: readonly string[]): boolean => refs.includes(s.sourceRef);
/** A price is on the card in red already. The demo is for what the item gives (except explicit trade-off demos). */
const isGift = (s: ChainStep): boolean => !s.bad;

const slotKey = (slots: readonly number[]): string => [...slots].sort((a, b) => a - b).join(',');

/** True duplicate beats (same text, effect, source, wave, and board slots) collapse to one; distinct waves, barrages and replay boosts stay! */
const once = (steps: readonly ChainStep[]): ChainStep[] =>
  steps.filter((s, i) => steps.findIndex(x =>
    x.causeText === s.causeText &&
    x.vfx === s.vfx &&
    x.sourceRef === s.sourceRef &&
    (x.kind === 'boost' || s.kind === 'boost' || x.waveIndex !== undefined || s.waveIndex !== undefined ? x.waveIndex === s.waveIndex : true) &&
    slotKey(x.affectedSlots) === slotKey(s.affectedSlots)
  ) === i);

const isReplayStep = (s: ChainStep): boolean => /^Replay \d/.test(s.causeText) || /^Hare Salvo /.test(s.sourceName);

/** Fold a Replay step's child Crit/boost beats into the Replay step itself so Replay 2/3 & 3/3 show their full damage cleanly. */
const foldReplayBoosts = (steps: readonly ChainStep[]): ChainStep[] => {
  const out: ChainStep[] = [];
  for (const s of steps) {
    const prev = out[out.length - 1];
    if (prev && isReplayStep(prev) && s.kind === 'boost' && s.id.startsWith(`${prev.id}-b`)) {
      out[out.length - 1] = {
        ...prev,
        damageDelta: prev.damageDelta + s.damageDelta,
        coinsDelta: prev.coinsDelta + s.coinsDelta,
        isCrit: Boolean(prev.isCrit || s.isCrit),
      };
    } else {
      out.push(s);
    }
  }
  return out;
};

const BARRAGE_KINDS: ReadonlySet<ChainStep['kind']> = new Set(['laser', 'blast', 'fire', 'ricochet']);
const BARRAGE_LABEL: Readonly<Record<string, string>> = {
  laser: 'Lasers zapped the board',
  blast: 'Blasts hit nearby cards',
  fire: 'Fires burned across the board',
  ricochet: 'Bounces hit across the board',
};

/**
 * When a multi-shot barrage (like Spectrum Nova or Chroma Supernova: 3 Lasers + 3 Blasts) exceeds `MAX_BEATS`,
 * combine repeated same-kind waves into one truthful summary beat with the full summed damage, coins, and slots
 * so zero shots are silently dropped.
 */
const compactBarrage = (steps: readonly ChainStep[], max: number): ChainStep[] => {
  if (steps.length <= max) return [...steps];
  const folded: ChainStep[] = [];
  for (const s of steps) {
    const prev = folded[folded.length - 1];
    if (prev && BARRAGE_KINDS.has(prev.kind) && s.kind === 'boost' && s.id.startsWith(`${prev.id}-b`)) {
      folded[folded.length - 1] = {
        ...prev,
        damageDelta: prev.damageDelta + s.damageDelta,
        coinsDelta: prev.coinsDelta + s.coinsDelta,
        isCrit: Boolean(prev.isCrit || s.isCrit),
      };
    } else {
      folded.push(s);
    }
  }
  if (folded.length <= max) return folded;
  const counts = new Map<ChainStep['kind'], number>();
  for (const s of folded) {
    if (BARRAGE_KINDS.has(s.kind) && s.damageDelta > 0) counts.set(s.kind, (counts.get(s.kind) ?? 0) + 1);
  }
  const out: ChainStep[] = [];
  const merged = new Set<ChainStep['kind']>();
  for (const s of folded) {
    if (BARRAGE_KINDS.has(s.kind) && s.damageDelta > 0 && (counts.get(s.kind) ?? 0) >= 2) {
      if (merged.has(s.kind)) continue;
      merged.add(s.kind);
      const group = folded.filter(x => x.kind === s.kind && x.damageDelta > 0);
      const totalDmg = group.reduce((sum, x) => sum + x.damageDelta, 0);
      const totalCoins = group.reduce((sum, x) => sum + x.coinsDelta, 0);
      const allSlots = [...new Set(group.flatMap(x => x.affectedSlots))];
      out.push({
        ...s,
        causeText: `${group.length} ${BARRAGE_LABEL[s.kind]}!`,
        badge: `+${Math.round(totalDmg)} damage`,
        damageDelta: totalDmg,
        coinsDelta: totalCoins,
        affectedSlots: allSlots,
      });
    } else {
      out.push(s);
    }
  }
  return out.slice(0, max);
};

/** A card that the Shop has changed. */
const isCrafted = (c: LabCard): boolean =>
  Boolean((c.material && c.material !== 'paper') || c.stamps?.length || c.bonusMoney || c.retriggerCount || c.wildMask || (c.stickyCharges ?? 0) > 1 || c.marked);

// ─── Evolution, Promoted Relic & Special-Item Verification ───────────────────

interface CheckCtx {
  ref: SceneRef;
  before: LabFightState;
  after: LabFightState;
  run: LabRunState;
  afterRun: LabRunState;
  pick: readonly Card[];
  pickSlots: ReadonlySet<number>;
  steps: readonly ChainStep[];
  mine: readonly ChainStep[];
  n: number;
}

const slotPowerSum = (f: LabFightState): number => f.slotPower.reduce((a, b) => a + b, 0);
const slotsBoosted = (before: LabFightState, after: LabFightState): number[] => {
  const out: number[] = [];
  const len = Math.max(before.board.length, after.board.length);
  for (let i = 0; i < len; i++) {
    if (Math.round(after.slotPower[i] ?? 0) > Math.round(before.slotPower[i] ?? 0)) out.push(i);
  }
  return out;
};
const countHolo = (f: LabFightState): number => f.board.filter(c => Boolean(c.holo)).length;
const countGold = (f: LabFightState): number => f.board.filter(c => c.material === 'gold').length;
const countBoardMarks = (f: LabFightState): number => f.board.filter(c => Boolean(c.marked || c.magnet)).length;
const countPickedMarks = (before: LabFightState, pick: readonly Card[]): number =>
  pick.filter(p => {
    const bc = before.board.find(c => c.id === p.id);
    return Boolean(bc && (bc.marked || bc.magnet));
  }).length;
const countPickedOils = (before: LabFightState, pick: readonly Card[]): number =>
  pick.filter(p => {
    const idx = before.board.findIndex(c => c.id === p.id);
    return idx >= 0 && Boolean(before.board[idx]?.stamps?.includes('oil') || before.oiledSlots?.includes(idx));
  }).length;
const hasKind = (steps: readonly ChainStep[], kind: ChainStep['kind']): boolean => steps.some(s => s.kind === kind);
const paintedVisible = (before: LabFightState, after: LabFightState): boolean => {
  const beforeById = new Map(before.board.map(c => [c.id, c]));
  return after.board.some(c => {
    const b = beforeById.get(c.id);
    return Boolean(b && b.color !== c.color);
  });
};
const hasBoardTwinPartner = (board: readonly LabCard[], card: LabCard, attrs: readonly AttributeName[]): boolean =>
  board.some(other => other.id !== card.id && (
    other.id === card.twinOf ||
    other.twinOf === card.id ||
    attrs.every(a => other[a] === card[a])
  ));
/** True when a card popped as a Twin (not picked, gone after) showed the Twin badge before the Match. */
const poppedBadgedTwin = (before: { board: readonly LabCard[] }, after: { board: readonly LabCard[] }, pick: readonly { id: string }[]): boolean => {
  const afterIds = new Set(after.board.map(c => c.id));
  return before.board.some(c => Boolean(c.twinOf) && !pick.some(p => p.id === c.id) && !afterIds.has(c.id));
};
const isSingleClearingSticky = (c: LabCard | undefined): boolean =>
  Boolean(c && !(c.bounty ?? 0) && (c.stickyCharges === 1 || (c.stickyCharges == null && c.health === 1 && c.stamps?.includes('sticky'))));
const isAnyStickyCard = (c: LabCard | undefined): boolean =>
  Boolean(c && !(c.bounty ?? 0) && ((c.stickyCharges ?? 0) >= 1 || c.stamps?.includes('sticky')));

/** Prefer clearing exactly 1 Sticky card cleanly (no 3-Sticky duplicate beats, and cleared slot refills non-Sticky). */
const checkSingleStickyClear = ({ before, after, pick, pickSlots, mine }: CheckCtx): number => {
  const clearing = pick.filter(p => isSingleClearingSticky(before.board.find(c => c.id === p.id)));
  const anySticky = pick.filter(p => isAnyStickyCard(before.board.find(c => c.id === p.id)));
  if (clearing.length !== 1 || anySticky.length !== 1 || mine.length === 0) return -1;
  const clearedSlot = before.board.findIndex(c => c.id === clearing[0].id);
  const cleanRefill = clearedSlot >= 0 && !isAnyStickyCard(after.board[clearedSlot]) ? 12 : 0;
  const exactOneTrigger = mine.filter(s => /Cleared a Sticky/.test(s.causeText)).length === 1 ? 16 : 0;
  const cleanPickSlots = [...pickSlots].every(idx => !isAnyStickyCard(after.board[idx])) ? 6 : 0;
  return 24 + cleanRefill + exactOneTrigger + cleanPickSlots;
};

/**
 * Verifies that an evolution (`:A` / `:B`), base payoff (like Piñata break), promoted relic (`relic:union-*`),
 * or special relic/hero ACTUALLY demonstrates its unique mechanic instead of falling back to base behavior.
 * Returns `< 0` to reject, `>= 0` as bonus score.
 */
const SPECIAL_CHECK: Readonly<Record<string, (c: CheckCtx) => number>> = {
  // Base weapons with specific payoff moments
  'weapon:field-stone': ({ before }) => (before.board.length === 15 ? 40 : -1),
  'weapon:pinata': ({ mine }) => (mine.some(s => s.coinsDelta > 0) ? 20 : -1),
  'weapon:paint-roller': ({ mine, before, after }) => (mine.length > 0 && paintedVisible(before, after) ? 18 : -1),
  'weapon:greedy-chest': ({ before, pick, mine }) => (
    mine.length > 0 && before.board.some(c => c.orchardKind === 'greedy_chest' && (c.orchardStacks ?? 0) >= 1 && pick.some(p => p.id === c.id)) ? 20 : -1
  ),
  'weapon:twin-seed': ({ n, before, after, pick, mine }) => {
    if (n < 1 || mine.length === 0) return -1;
    const pickedTwins = pick.map(p => before.board.find(c => c.id === p.id)).filter((c): c is LabCard => Boolean(c?.twinOf));
    const poppedAny = poppedBadgedTwin(before, after, pick);
    if (pickedTwins.length === 0 && !poppedAny) return -1;
    const beforeClean = before.board.every(c => !c.twinOf || hasBoardTwinPartner(before.board, c, before.activeAttributes));
    const afterClean = after.board.every(c => !c.twinOf || hasBoardTwinPartner(after.board, c, after.activeAttributes));
    const newPaired = after.board.some(c => Boolean(c.twinOf) && !before.board.some(b => b.id === c.id) && hasBoardTwinPartner(after.board, c, after.activeAttributes));
    return 18 + (poppedAny ? 12 : 0) + (beforeClean ? 10 : 0) + (afterClean ? 10 : 0) + (newPaired ? 6 : 0);
  },
  'weapon:understudy': ({ pick, steps }) => {
    if (pick.every(c => c.shape === 'oval')) return -1;
    const blasts = once(steps.filter(s => s.kind === 'blast'));
    if (blasts.length !== 2) return -1;
    const bp = blasts.filter(s => s.sourceRef === 'weapon:blast-powder').length;
    const us = blasts.filter(s => s.sourceRef === 'weapon:understudy').length;
    if (us < 1) return -1;
    if (bp === 1 && us === 1) return blasts[0].sourceRef === 'weapon:blast-powder' ? 36 : 24;
    return us === 2 ? 16 : -1;
  },
  'weapon:oil-canister': ({ before, pick, mine }) => {
    const pickedOils = countPickedOils(before, pick);
    const fires = mine.filter(s => s.kind === 'fire');
    return pickedOils === 1 && fires.length === 1 && fires[0].affectedSlots.length >= 4 ? 26 : -1;
  },
  'weapon:world-brush': ({ mine, before, after }) => (
    mine.length > 0 && new Set(before.board.map(c => c.color)).size > 1 && new Set(after.board.map(c => c.color)).size === 1 ? 16 : -1
  ),

  // Evolution A & B checks — every evolution must show its own upgrade!
  'weapon:link-stone:A': ({ mine }) => (mine.some(s => /(?:[2-9]|\d{2,}) Links popped/.test(s.causeText)) ? 22 : -1),
  'weapon:link-stone:B': ({ mine }) => (mine.some(s => s.kind === 'link' && s.damageDelta >= WEAPON_UPGRADES['link-stone'].evoBPopDmg[0]) ? 12 : -1),
  'weapon:blast-powder:A': ({ mine }) => (hasKind(mine, 'blast') && hasKind(mine, 'fire') ? 16 : -1),
  'weapon:blast-powder:B': ({ mine }) => (mine.some(s => s.kind === 'blast' && s.affectedSlots.length >= 9) ? 16 : -1),
  'weapon:flint-spark:A': ({ mine }) => (mine.some(s => s.kind === 'fire' && s.affectedSlots.length >= 5) ? 16 : -1),
  'weapon:flint-spark:B': ({ mine }) => (hasKind(mine, 'fire') && (mine.some(s => s.kind === 'boost' && /×3/.test(s.say ?? s.badge)) || mine.some(s => s.kind === 'fire' && s.damageDelta >= 50)) ? 16 : -1),
  'weapon:paint-roller:A': ({ mine, before, after }) => (mine.length > 0 && paintedVisible(before, after) && countHolo(after) >= countHolo(before) + 2 ? 20 : -1),
  'weapon:paint-roller:B': ({ mine, before, after }) => (
    mine.some(s => s.kind === 'boost' && /1\.85/.test(s.say ?? s.badge)) && new Set(before.board.map(c => c.color)).size > 1 && countHolo(after) > countHolo(before) ? 20 : -1
  ),
  'weapon:falling-tiles:A': ({ mine, after }) => (mine.length > 0 && after.board.some(c => (c.bonusMoney ?? 0) > 0) ? 14 : -1),
  'weapon:falling-tiles:B': ({ mine }) => (mine.some(s => s.causeText.includes(`+${WEAPON_UPGRADES['falling-tiles'].evoBDmgPerRow[0]}`)) ? 12 : -1),
  'weapon:neat-freak:A': ({ mine, before, after }) => (mine.length > 0 && slotPowerSum(after) > slotPowerSum(before) ? 16 : -1),
  'weapon:neat-freak:B': ({ mine }) => (mine.some(s => s.damageDelta >= WEAPON_UPGRADES['neat-freak'].evoBTouchDmg[0]) ? 12 : -1),
  'weapon:field-stone:A': ({ mine, before, after }) => (before.board.length === 18 && mine.length > 0 && slotPowerSum(after) > slotPowerSum(before) ? 16 : -1),
  'weapon:field-stone:B': ({ mine }) => (mine.some(s => /Sticky/.test(s.causeText)) ? 16 : -1),
  'weapon:magnet:A': ({ before, pick, mine, steps }) => (
    countPickedMarks(before, pick) === 1 && hasKind(mine, 'mark')
      ? (hasKind(mine, 'laser') ? 24 : hasKind(steps, 'laser') || mine.some(s => /Laser/.test(s.causeText)) ? 18 : -1)
      : -1
  ),
  'weapon:magnet:B': ({ mine }) => (mine.some(s => s.kind === 'mark' && /Echo/.test(s.causeText)) ? (hasKind(mine, 'echo') ? 22 : 12) : -1),
  'weapon:war-drum:A': ({ mine, before, after }) => (hasKind(mine, 'streak') && slotPowerSum(after) > slotPowerSum(before) ? (hasKind(mine, 'ricochet') ? 22 : 10) : -1),
  'weapon:war-drum:B': ({ mine, steps }) => (hasKind(mine, 'streak') ? (steps.some(s => s.isCrit) ? 24 : 10) : -1),
  'weapon:keen-dagger:B': ({ mine }) => (mine.some(s => /2\.5/.test(s.causeText) || /2\.5/.test(s.say ?? '')) ? 14 : -1),
  'weapon:snowball:A': ({ mine, steps }) => (hasKind(mine, 'streak') && (hasKind(mine, 'blast') || steps.some(s => s.kind === 'blast')) ? 20 : -1),
  'weapon:snowball:B': ({ mine }) => (mine.some(s => s.damageDelta >= WEAPON_UPGRADES.snowball.evoBGrowDmg[0]) ? 12 : -1),
  'weapon:mirror-splitter': ({ before, pick, mine }) => {
    const pickedMirrors = pick.filter(p => Boolean(before.board.find(c => c.id === p.id)?.isMirrorSplitter)).length;
    const lasers = mine.filter(s => s.kind === 'laser');
    if (pickedMirrors !== 1 || lasers.length === 0) return -1;
    return lasers.length === 1 ? 26 : 16;
  },
  'weapon:mirror-splitter:A': ({ before, pick, mine }) => {
    const pickedMirrors = pick.filter(p => Boolean(before.board.find(c => c.id === p.id)?.isMirrorSplitter)).length;
    const lasers = mine.filter(s => s.kind === 'laser');
    if (pickedMirrors !== 1 || lasers.length < 2) return -1;
    return lasers.length === 2 ? 26 : 18;
  },
  'weapon:mirror-splitter:B': ({ before, after, pick, mine }) => {
    const pickedMirrors = pick.filter(p => Boolean(before.board.find(c => c.id === p.id)?.isMirrorSplitter)).length;
    const lasers = mine.filter(s => s.kind === 'laser' && s.damageDelta >= 70);
    if (pickedMirrors !== 1 || countHolo(before) > 0 || lasers.length === 0 || countHolo(after) <= countHolo(before)) return -1;
    return lasers.length === 1 ? 28 : 18;
  },
  'weapon:oil-canister:A': ({ mine, before, after, pick }) => {
    const pickedOils = countPickedOils(before, pick);
    const fires = mine.filter(s => s.kind === 'fire');
    if (
      pickedOils !== 1 ||
      fires.length !== 1 ||
      fires[0].affectedSlots.length < 4 ||
      slotPowerSum(before) > 0 ||
      new Set(before.board.map(c => c.color)).size <= 1
    ) return -1;
    const redGain = after.board.filter(c => c.color === 'red').length - before.board.filter(c => c.color === 'red').length;
    if (redGain <= 0) return -1;
    return 18 + Math.min(18, redGain * 4);
  },
  'weapon:oil-canister:B': ({ before, pick, mine }) => {
    const pickedOils = countPickedOils(before, pick);
    const fires = mine.filter(s => s.kind === 'fire');
    const blasts = mine.filter(s => s.kind === 'blast');
    if (pickedOils !== 1 || fires.length !== 1 || blasts.length !== 1) return -1;
    return 20 + (fires[0].affectedSlots.length >= 4 ? 12 : 0);
  },
  'weapon:mirror-shard:A': ({ mine, before, after }) => (mine.length > 0 && slotsBoosted(before, after).length >= 3 ? 16 : -1),
  'weapon:mirror-shard:B': ({ mine }) => (mine.some(s => s.causeText.includes(`+${WEAPON_UPGRADES['mirror-shard'].evoBSpotPower[0]}`)) ? 12 : -1),
  'weapon:prismatic-ray:A': ({ mine }) => (mine.some(s => s.kind === 'laser' && s.affectedSlots.length >= 6) ? 16 : -1),
  'weapon:prismatic-ray:B': ({ mine }) => (hasKind(mine, 'laser') && (mine.some(s => s.kind === 'boost' && /×2/.test(s.say ?? s.badge)) || mine.some(s => s.kind === 'laser' && s.damageDelta >= 70)) ? 16 : -1),
  'weapon:chaos-shard:A': ({ mine, before, after }) => (mine.some(s => s.kind === 'ricochet' && s.affectedSlots.length >= 5) && countHolo(after) > countHolo(before) ? 16 : -1),
  'weapon:chaos-shard:B': ({ mine }) => (hasKind(mine, 'ricochet') && (mine.some(s => s.kind === 'boost' && /×2/.test(s.say ?? s.badge)) || mine.some(s => s.kind === 'ricochet' && s.damageDelta >= 80)) ? 16 : -1),
  'weapon:rally-horn:A': ({ mine, steps }) => (hasKind(mine, 'bolt') && (hasKind(mine, 'laser') || steps.some(s => s.kind === 'laser')) ? 18 : -1),
  'weapon:rally-horn:B': ({ mine, steps }) => (hasKind(mine, 'bolt') && (hasKind(mine, 'laser') || steps.some(s => s.kind === 'laser')) ? 18 : -1),
  'weapon:pinata:A': ({ mine, before, after }) => (mine.some(s => s.coinsDelta > 0) && countHolo(after) >= countHolo(before) + 3 ? 20 : -1),
  'weapon:pinata:B': ({ mine }) => (mine.some(s => /Board Wipe/.test(s.causeText)) ? 20 : -1),
  'weapon:greedy-chest:A': ({ mine, after }) => (mine.length > 0 && after.board.filter(c => c.orchardKind === 'greedy_chest').length >= 2 ? 18 : -1),
  'weapon:greedy-chest:B': ({ mine, after }) => (mine.some(s => s.damageDelta >= 200) && after.board.some(c => c.orchardKind === 'greedy_chest') ? 18 : -1),
  'weapon:aegis-ward:A': ({ mine, before, after }) => (mine.length > 0 && after.shields > before.shields ? 18 : -1),
  'weapon:aegis-ward:B': ({ mine, steps }) => (hasKind(mine, 'shield') && (hasKind(mine, 'blast') || steps.some(s => s.kind === 'blast')) ? 20 : -1),
  'weapon:trash-compactor:A': ({ mine }) => (mine.some(s => /Board Wipe/.test(s.causeText)) ? 18 : -1),
  'weapon:trash-compactor:B': ({ mine, before }) => (before.board.length === 6 && mine.some(s => s.kind === 'boost' && /1\.25/.test(s.say ?? s.badge)) ? 18 : -1),
  'weapon:crossbow-sight:A': ({ before, after, pick, mine }) => {
    const pickedMarks = countPickedMarks(before, pick);
    const beforeMarks = countBoardMarks(before);
    const afterMarks = countBoardMarks(after);
    return pickedMarks === 1 && afterMarks > beforeMarks &&
      mine.some(s => /3\.25|3\.3/.test(s.causeText) || /3\.25|3\.3/.test(s.say ?? ''))
      ? 18
      : -1;
  },
  'weapon:crossbow-sight:B': ({ mine, steps }) => (hasKind(mine, 'boost') && (hasKind(mine, 'laser') || steps.some(s => s.kind === 'laser')) ? 18 : -1),
  'weapon:bowling-ball:A': ({ mine, before, after }) => (mine.length > 0 && slotsBoosted(before, after).length >= 3 ? 16 : -1),
  'weapon:bowling-ball:B': ({ mine }) => {
    const strike = WEAPON_UPGRADES['bowling-ball'].line3Dmg[0] * 2;
    // The exact Lv 1 Strike first (a 3-card row), so the demo shows the very number on the card. A 4-card column
    // Strike pays a little more (its floor guard) and out-weighs it in `weigh`: it is only a fallback.
    if (mine.some(s => s.damageDelta === strike)) return 60;
    return mine.some(s => s.damageDelta >= strike) ? 8 : mine.some(s => s.damageDelta >= 70) ? 4 : -1;
  },
  'weapon:card-lasso:A': ({ mine, after }) => (mine.length > 0 && after.board.some(c => (c.bonusPoints ?? 0) >= 16) ? 16 : -1),
  'weapon:card-lasso:B': ({ mine }) => (mine.some(s => s.damageDelta >= WEAPON_UPGRADES['card-lasso'].evoBCaughtDmg[0]) ? 12 : -1),
  'weapon:twin-seed:A': ({ n, before, after, pick, mine }) => {
    if (n < 1 || !mine.some(s => /Twin/.test(s.causeText))) return -1;
    const poppedAny = poppedBadgedTwin(before, after, pick);
    const pickedTwins = pick.some(p => Boolean(before.board.find(c => c.id === p.id)?.twinOf));
    if (!pickedTwins || !poppedAny) return -1;
    const beforeClean = before.board.every(c => !c.twinOf || hasBoardTwinPartner(before.board, c, before.activeAttributes));
    const afterClean = after.board.every(c => !c.twinOf || hasBoardTwinPartner(after.board, c, after.activeAttributes));
    const hasEcho = mine.some(s => s.kind === 'echo' && !/Twin/.test(s.causeText));
    return (hasEcho ? 24 : 14) + 12 + (beforeClean ? 8 : 0) + (afterClean ? 8 : 0);
  },
  'weapon:twin-seed:B': ({ n, before, after, pick, mine }) => {
    if (n < 1 || !mine.some(s => s.damageDelta >= WEAPON_UPGRADES['twin-seed'].evoBTwinDmg[0])) return -1;
    const poppedAny = poppedBadgedTwin(before, after, pick);
    const pickedTwins = pick.some(p => Boolean(before.board.find(c => c.id === p.id)?.twinOf));
    if (!pickedTwins && !poppedAny) return -1;
    const beforeClean = before.board.every(c => !c.twinOf || hasBoardTwinPartner(before.board, c, before.activeAttributes));
    const afterClean = after.board.every(c => !c.twinOf || hasBoardTwinPartner(after.board, c, after.activeAttributes));
    const newPaired = after.board.some(c => Boolean(c.twinOf) && !before.board.some(b => b.id === c.id) && hasBoardTwinPartner(after.board, c, after.activeAttributes));
    return 18 + (poppedAny ? 12 : 0) + (beforeClean ? 10 : 0) + (afterClean ? 10 : 0) + (newPaired ? 6 : 0);
  },
  'weapon:golden-goose:A': ({ mine, after }) => (mine.some(s => s.damageDelta >= 100) && after.board.some(c => c.holo && c.material === 'gold') ? 16 : -1),
  'weapon:golden-goose:B': ({ mine, after }) => (mine.some(s => /stored/.test(s.causeText)) && after.board.some(c => c.orchardKind === 'golden_egg' || c.goldenEgg) ? 20 : -1),
  'weapon:clone-mirror': ({ mine, run, afterRun, pick }) => {
    const added = (afterRun.deck?.length ?? 0) - (run.deck?.length ?? 0);
    if (!mine.length || added < 3) return -1;
    const third = pick[2] as LabCard | undefined;
    return 16 + (third?.holo ? 10 : 0);
  },
  'weapon:clone-mirror:A': ({ mine, run, afterRun }) => {
    const startLen = run.deck?.length ?? 0;
    const addedCards = (afterRun.deck ?? []).slice(startLen);
    return mine.length > 0 && addedCards.length >= 4 && addedCards.every(c => Boolean(c.holo) && (c.bonusPoints ?? 0) >= 15) ? 20 : -1;
  },
  'weapon:clone-mirror:B': ({ mine, run, afterRun }) => {
    const added = (afterRun.deck?.length ?? 0) - (run.deck?.length ?? 0);
    return mine.some(s => s.kind === 'boost' && /×2\.2/.test(s.say ?? s.badge)) && added >= 3 ? 20 : -1;
  },
  'weapon:proximity-mine': ({ before, pick, mine }) => {
    const minesPicked = pick.filter(p => Boolean(before.board.find(c => c.id === p.id)?.stamps?.includes('powder'))).length;
    const blasts = mine.filter(s => s.kind === 'blast');
    return minesPicked === 1 && blasts.length === 1 ? 26 : -1;
  },
  'weapon:proximity-mine:A': ({ before, pick, mine }) => {
    const blasts = mine.filter(s => s.kind === 'blast');
    if (blasts.length < 2) return -1;
    const minesPicked = pick.filter(p => Boolean(before.board.find(c => c.id === p.id)?.stamps?.includes('powder'))).length;
    const chained = mine.some(s => /chained/i.test(s.causeText)) || blasts.length > minesPicked;
    if (!chained) return -1;
    return minesPicked === 1 ? 30 : 18;
  },
  'weapon:proximity-mine:B': ({ before, after, pick, mine }) => {
    const minesPicked = pick.filter(p => Boolean(before.board.find(c => c.id === p.id)?.stamps?.includes('powder'))).length;
    const blasts = mine.filter(s => s.kind === 'blast');
    if (minesPicked !== 1 || blasts.length !== 1 || slotPowerSum(after) <= slotPowerSum(before)) return -1;
    return 20 + (slotPowerSum(before) === 0 ? 12 : 0);
  },
  'weapon:bonsai-sapling:A': ({ mine, after }) => (mine.some(s => /22%/.test(s.causeText)) && after.board.some(c => c.orchardKind === 'bonsai') ? 18 : -1),
  'weapon:bonsai-sapling:B': ({ mine }) => (mine.some(s => /50%/.test(s.causeText)) ? 16 : -1),
  'weapon:wild-card:A': ({ mine, before, pick }) => (
    mine.length > 0 && pick.some(c => {
      const m = (c as LabCard).wildMask;
      return Boolean(m && !c.isWild && Object.keys(m).some(t => before.activeAttributes.includes(t as AttributeName)));
    }) ? 16 : -1
  ),
  'weapon:wild-card:B': ({ mine }) => (mine.some(s => /15 coins/.test(s.causeText)) ? 16 : -1),
  'weapon:echo-stone:A': ({ mine }) => (mine.some(s => /Holo/.test(s.causeText)) ? 18 : -1),
  'weapon:echo-stone:B': ({ mine }) => (mine.some(s => /1\.15|1\.2/.test(s.say ?? s.badge)) && mine.some(s => /More Echo|Echo chance/.test(s.causeText)) ? 18 : -1),
  'weapon:prism-compass:A': ({ mine, steps }) => (
    mine.some(s => s.kind === 'prism' && /Echo/.test(s.causeText))
      ? (steps.some(s => s.kind === 'echo') ? 26 : 18)
      : -1
  ),
  'weapon:prism-compass:B': ({ mine, steps }) => (hasKind(mine, 'prism') && steps.some(s => s.kind === 'laser') && steps.some(s => s.kind === 'blast') ? 22 : -1),
  'weapon:overvolt-coil:A': ({ mine }) => (mine.some(s => s.damageDelta >= WEAPON_UPGRADES['overvolt-coil'].evoABoltDmg[0]) ? 12 : -1),
  'weapon:overvolt-coil:B': ({ mine }) => (mine.some(s => s.damageDelta >= WEAPON_UPGRADES['overvolt-coil'].evoBBoltDmg[0]) ? 14 : -1),
  'weapon:sniper-lens:A': ({ mine, before, after }) => (hasKind(mine, 'slot_power') && slotsBoosted(before, after).length >= 3 ? 16 : -1),
  'weapon:sniper-lens:B': ({ mine }) => (mine.some(s => /2\.2/.test(s.causeText) || /2\.2/.test(s.say ?? '')) ? 16 : -1),
  'weapon:understudy:A': ({ before, steps }) => {
    const blasts = once(steps.filter(s => s.kind === 'blast'));
    const fires = once(steps.filter(s => s.kind === 'fire'));
    if (blasts.length !== 2 || fires.length !== 2) return -1;
    const bp = blasts.filter(s => s.sourceRef === 'weapon:blast-powder').length;
    const usB = blasts.filter(s => s.sourceRef === 'weapon:understudy').length;
    const fs = fires.filter(s => s.sourceRef === 'weapon:flint-spark').length;
    const usF = fires.filter(s => s.sourceRef === 'weapon:understudy').length;
    if (usB < 1 || usF < 1) return -1;
    const cleanSpots = slotPowerSum(before) === 0 ? 10 : 0;
    const splitBonus = bp === 1 && usB === 1 && fs === 1 && usF === 1 ? 14 : 0;
    const origFirst = blasts[0].sourceRef === 'weapon:blast-powder' && fires[0].sourceRef === 'weapon:flint-spark' ? 10 : 0;
    return 18 + cleanSpots + splitBonus + origFirst;
  },
  'weapon:understudy:B': ({ steps, mine }) => {
    const rawLasers = steps.filter(s => s.kind === 'laser');
    const lasers = once(rawLasers);
    if (rawLasers.length < 3 || rawLasers.length > 4 || lasers.length < 3 || !mine.some(s => s.isCrit)) return -1;
    const uniqueRows = new Set(lasers.map(s => slotKey(s.affectedSlots))).size;
    if (uniqueRows < 2) return -1;
    const usLasers = lasers.filter(s => s.sourceRef === 'weapon:understudy').length;
    if (usLasers < 1) return -1;
    const exact3 = rawLasers.length === 3 ? 10 : 0;
    const allDistinct = uniqueRows >= 3 ? 8 : 0;
    const origFirst = lasers[0].sourceRef === 'weapon:prismatic-ray' ? 10 : 0;
    const twoCopies = usLasers === 2 ? 12 : 0;
    return 20 + exact3 + allDistinct + origFirst + twoCopies;
  },
  'weapon:world-brush:A': ({ mine, before, after }) => (
    mine.length > 0 && new Set(before.board.map(c => c.color)).size > 1 && new Set(after.board.map(c => c.color)).size === 1 && countHolo(after) >= countHolo(before) + 3 ? 18 : -1
  ),
  'weapon:world-brush:B': ({ mine, before, after }) => (
    mine.length > 0 && new Set(before.board.map(c => c.color)).size > 1 && new Set(after.board.map(c => c.color)).size === 1 && countGold(after) >= countGold(before) + 3 ? 18 : -1
  ),

  // Special crafts
  'craft:craft-glass-6': ({ before, after, pick, mine }) => {
    const glassPicked = pick.filter(p => before.board.find(c => c.id === p.id)?.material === 'glass');
    if (glassPicked.length !== 1) return -1;
    const glassSlot = before.board.findIndex(c => c.id === glassPicked[0].id);
    if (glassSlot < 0 || !mine.some(s => /Glass card broke/.test(s.causeText))) return -1;
    if (after.board[glassSlot]?.material === 'glass') return -1;
    return 42;
  },
  'craft:craft-prism-3': ({ before, pick, pickSlots, mine }) => {
    const prismPicked = pick.filter(p => Boolean(before.board.find(c => c.id === p.id)?.stamps?.includes('prism')));
    const lasers = mine.filter(s => s.kind === 'laser');
    if (prismPicked.length !== 1 || lasers.length === 0) return -1;
    if (new Set(lasers.map(s => slotKey(s.affectedSlots))).size !== lasers.length) return -1;
    const usedBendSlots = new Set<number>();
    for (let k = 1; k < lasers.length; k++) {
      const prev = new Set(lasers[k - 1].affectedSlots);
      const bendSlot = lasers[k].affectedSlots.find(s =>
        prev.has(s) && !pickSlots.has(s) && !usedBendSlots.has(s) && Boolean(before.board[s]?.stamps?.includes('prism'))
      );
      if (bendSlot === undefined) return -1;
      usedBendSlots.add(bendSlot);
    }
    return lasers.length >= 2 ? 44 : 36;
  },
  'craft:craft-mark-6': ({ before, pick, mine }) => {
    const pickedMarked = pick.filter(p => Boolean(before.board.find(c => c.id === p.id)?.marked)).length;
    const pickedAnyMark = pick.filter(p => {
      const bc = before.board.find(c => c.id === p.id);
      return Boolean(bc && (bc.marked || bc.magnet));
    }).length;
    return pickedMarked === 1 && pickedAnyMark === 1 && mine.some(s => s.kind === 'mark' && s.damageDelta > 0) ? 42 : -1;
  },

  // Special relics & board-transform relics
  'relic:bingo-card': ({ mine }) => (
    mine.some(s => /BINGO #1!/.test(s.causeText) && s.damageDelta === 30) ? 30 : -1
  ),
  'relic:double-dip-sap': ({ before, after, pick, mine }) => {
    const stickyInPick = pick.filter(p => {
      const bc = before.board.find(c => c.id === p.id);
      return Boolean(bc && ((bc.stickyCharges ?? bc.health ?? 0) >= 2 || bc.stickyCharges === 1) && !(bc.bounty ?? 0));
    });
    if (stickyInPick.length !== 1) return -1;
    const bc = before.board.find(c => c.id === stickyInPick[0].id);
    const ac = after.board.find(c => c.id === stickyInPick[0].id);
    const intact = Boolean(bc && (bc.stickyCharges ?? bc.health ?? 0) >= 2 && ac && (ac.stickyCharges ?? ac.health ?? 0) >= 1);
    return intact && mine.length > 0 ? 30 : -1;
  },
  'relic:prism-chrysalis': ({ before, after, pick, mine }) => {
    const pickedChrys = pick.filter(p => before.board.find(c => c.id === p.id)?.orchardKind === 'chrysalis').length;
    if (pickedChrys !== 1 || !mine.length) return -1;
    const beforeById = new Map(before.board.map(c => [c.id, c]));
    const grewOther = after.board.some(ac => {
      const bc = beforeById.get(ac.id);
      return Boolean(bc && ac.orchardKind === 'chrysalis' && bc.orchardKind === 'chrysalis' && (ac.orchardStacks ?? 0) > (bc.orchardStacks ?? 0));
    });
    return grewOther ? 34 : 20;
  },
  'relic:pyro-mint': ({ steps, mine }) => (
    mine.length === 1 && steps.filter(s => s.kind === 'fire').length === 1 ? 30 : mine.length > 0 ? 12 : -1
  ),
  'relic:smelt-hammer': ({ before, after, steps, mine }) => {
    const steelBefore = before.board.filter(c => c.material === 'steel').length;
    const steelAfter = after.board.filter(c => c.material === 'steel').length;
    return steelBefore === 1 && steelAfter === 0 && mine.length > 0 && steps.some(s => s.kind === 'blast' && s.sourceRef !== 'relic:smelt-hammer') ? 42 : -1;
  },
  'relic:iron-bamboo': ({ steps, mine }) => (
    mine.length > 0 && steps.filter(s => s.kind === 'blast').length >= 2 ? 28 : mine.length > 0 && steps.some(s => s.kind === 'blast') ? 14 : -1
  ),
  'relic:fourth-beat': ({ steps, mine }) => {
    const rawLasers = steps.filter(s => s.kind === 'laser');
    const lasers = once(rawLasers);
    if (mine.length === 0 || rawLasers.length < 3 || rawLasers.length > 4 || lasers.length < 3) return -1;
    const uniqueRows = new Set(lasers.map(s => slotKey(s.affectedSlots))).size;
    if (uniqueRows < 2) return -1;
    return 32 + (rawLasers.length === 3 ? 10 : 0) + (uniqueRows >= 3 ? 6 : 0);
  },
  'relic:confetti-nova': checkSingleStickyClear,
  'relic:amber-hammer': checkSingleStickyClear,
  'relic:candy-cannon': checkSingleStickyClear,
  'relic:sticky-shrapnel': ctx => {
    const base = checkSingleStickyClear(ctx);
    if (base < 0) return -1;
    const blasts = ctx.mine.filter(s => s.kind === 'blast' && s.damageDelta > 0);
    return blasts.length === 1 ? base + 12 : blasts.length > 0 ? base : -1;
  },
  'relic:storm-capacitor': ({ steps, mine }) => (
    mine.length > 0 && steps.some(s => s.kind === 'bolt' && s.sourceRef !== 'relic:storm-capacitor') ? 26 : -1
  ),
  'relic:kintsugi-gold': ({ before, pick, mine }) => {
    const glassInPick = pick.filter(p => before.board.find(c => c.id === p.id)?.material === 'glass').length;
    return mine.length > 0 ? (glassInPick === 1 ? 26 : 12) : -1;
  },
  'relic:tar-detonator': ({ before, mine, n }) => {
    if (!mine.length) return -1;
    const stickyOnBoard = before.board.filter(c => (c.stickyCharges ?? 0) > 1 && !(c.bounty ?? 0)).length;
    return Math.max(4, 24 - n * 3 - Math.max(0, stickyOnBoard - 2) * 4);
  },
  'relic:marked-column': ({ before, pick, mine }) => {
    const pickedMarks = pick.filter(p => {
      const bc = before.board.find(c => c.id === p.id);
      return Boolean(bc && (bc.marked || bc.magnet));
    }).length;
    const blasts = mine.filter(s => s.kind === 'blast');
    return pickedMarks === 1 && blasts.length === 1 ? 30 : -1;
  },
  'relic:chain-bounty': ({ mine }) => (mine.some(s => /popped [1-9]/.test(s.causeText)) ? 20 : -1),
  'relic:trait-sculptor': ({ before, after, pick, pickSlots }) => {
    const sameColor = pick.every(c => c.color === pick[0].color);
    const sameShape = pick.every(c => c.shape === pick[0].shape);
    if (!sameColor && !sameShape) return -1;
    const slots = [...pickSlots];
    const newCards = slots.map(i => after.board[i]).filter(Boolean);
    if (newCards.length !== 3) return -1;
    const colorKept = sameColor && newCards.every(c => c.color === pick[0].color);
    const shapeKept = sameShape && newCards.every(c => c.shape === pick[0].shape);
    if (!colorKept && !shapeKept) return -1;
    return before.board.filter(c => (colorKept ? c.color === pick[0].color : c.shape === pick[0].shape)).length <= 7 ? 42 : 34;
  },
  'relic:miracle-fertilizer': ({ before, after, pickSlots }) => {
    const idx = before.board.findIndex((c, i) => c.orchardKind === 'bonsai' && !pickSlots.has(i));
    if (idx < 0) return -1;
    const bStacks = before.board[idx]?.orchardStacks ?? 0;
    const aCard = after.board.find(c => c.id === before.board[idx].id);
    return aCard && (aCard.orchardStacks ?? 0) >= bStacks + 2 ? 40 : -1;
  },
  'relic:harvest-scythe': ({ before, pick, steps, after }) => {
    const hit = steps.some(s => /Harvest Scythe/.test(s.causeText));
    const replanted = after.board.some(c => c.orchardKind === 'greedy_chest');
    const grown = pick.some(p => {
      const bc = before.board.find(c => c.id === p.id);
      return Boolean(bc && bc.orchardKind === 'greedy_chest' && (bc.orchardStacks ?? 0) >= 1);
    });
    return hit && replanted ? (grown ? 44 : 26) : -1;
  },
  'relic:treasure-map': ({ before, after, pickSlots, steps }) => (
    before.hiddenChestSlot != null && pickSlots.has(before.hiddenChestSlot) && after.hiddenChestSlot == null &&
    steps.some(s => /Hidden Treasure Chest/.test(s.causeText)) ? 42 : -1
  ),
  'relic:dread-banner': ({ before, after, pickSlots, steps }) => (
    before.hiddenChestSlot != null && pickSlots.has(before.hiddenChestSlot) && after.hiddenChestSlot == null &&
    steps.some(s => /Hidden Treasure Chest/.test(s.causeText)) ? 42 : -1
  ),
  'relic:tardigrade-shell': ({ before, after, run, afterRun, pick }) => (
    before.shields >= 1 && pick.some(c => Boolean((c as LabCard).isTrapSpike)) &&
    after.shields === before.shields - 1 && afterRun.hearts === run.hearts ? 40 : -1
  ),
  'relic:midas-debt': ({ steps }) => (steps.some(s => s.sourceRef === 'relic:midas-debt') ? 36 : -1),
  'relic:phoenix-feather': ({ mine }) => (mine.some(s => /wiped the board/.test(s.causeText)) ? 42 : -1),
  'relic:nine-lives': ({ mine }) => (mine.some(s => /double damage|100%/i.test(s.causeText)) ? 42 : -1),

  // Promoted standalone combo relics (`relic:union-*`)
  'relic:union-nova-cannon': ({ steps, mine }) => (
    mine.length > 0 && steps.filter(s => s.kind === 'laser').length === 1 ? 36 : -1
  ),
  'relic:union-solar-refinery': ({ steps, mine }) => (
    mine.length > 0 && steps.filter(s => s.kind === 'laser').length === 1 ? 36 : -1
  ),
  'relic:union-streamer-pinata': ({ mine }) => (
    mine.some(s => s.damageDelta > 0) ? 36 : -1
  ),
  'relic:union-sonic-boom': ({ before, after, mine }) => (
    mine.length > 0 && after.timeLeftMs > before.timeLeftMs ? 42 : -1
  ),
  'relic:union-mural-master': ({ before, after, mine }) => (
    mine.length > 0 &&
    new Set(before.board.map(c => c.color)).size > 1 &&
    new Set(after.board.map(c => c.color)).size > 1 &&
    paintedVisible(before, after)
      ? 42
      : -1
  ),
  'relic:union-bounty-corral': ({ mine }) => (
    mine.some(s => s.damageDelta > 0) ? 38 : -1
  ),
  'relic:union-ironwood-grove': ({ before, pick, mine }) => (
    mine.length > 0 &&
    before.board.some(c => c.orchardKind === 'bonsai') &&
    !pick.some(p => before.board.find(c => c.id === p.id)?.orchardKind === 'bonsai')
      ? 42
      : -1
  ),
  'relic:union-chain-crater': ({ steps, mine }) => (
    mine.length > 0 && steps.some(s => s.kind === 'blast' && s.sourceRef !== 'relic:union-chain-crater') ? 42 : -1
  ),
  'relic:union-dragon-forge': ({ steps, mine }) => (
    mine.length > 0 && steps.filter(s => s.kind === 'fire' && s.sourceRef !== 'relic:union-dragon-forge').length === 1 ? 42 : -1
  ),
  'relic:union-twin-joker': ({ mine }) => (
    mine.length > 0 ? (mine.some(s => /Wild/.test(s.causeText)) ? 46 : 24) : -1
  ),
  'relic:union-bulwark-anvil': ({ n, before, mine }) => (
    n === 0 && before.shields >= 1 && mine.length > 0 ? 40 : -1
  ),
  'relic:union-frostbite-shiv': ({ steps, mine }) => (
    mine.length > 0 && steps.some(s => Boolean(s.isCrit) || /^CRIT/.test(s.causeText)) ? 42 : -1
  ),
  'relic:union-gilded-canvas': ({ before, after, mine }) => (
    mine.length > 0 && new Set(before.board.map(c => c.color)).size > 1 && countGold(after) >= countGold(before) + 2 ? 42 : -1
  ),
  'relic:union-confetti-keg': ({ steps, mine }) => (
    mine.length > 0 && steps.some(s => s.kind === 'blast' && s.sourceRef !== 'relic:union-confetti-keg') ? 42 : -1
  ),
  'relic:union-crushed-bulwark': ({ before, after, mine }) => (
    mine.some(s => s.damageDelta > 0) && after.shields > before.shields ? 44 : -1
  ),
  'relic:union-painted-pinata': ({ before, after, pick, mine }) => {
    const cleared = checkSingleStickyClear({ ref: 'relic:union-painted-pinata', before, after, run: {} as LabRunState, afterRun: {} as LabRunState, pick, pickSlots: new Set(), steps: [], mine, n: 0 });
    if (cleared < 0) return -1;
    return new Set(before.board.map(c => c.color)).size > 1 &&
      new Set(after.board.map(c => c.color)).size === 1 &&
      countHolo(after) >= countHolo(before) + 3
      ? 44
      : -1;
  },

  // All 6 Crimson Dares
  'dare:hourglass_hoard': ({ before, after, afterRun, pick }) => (
    pick.filter(c => Boolean((c as LabCard).isCursedChest)).length === 1 && after.timeLeftMs < before.timeLeftMs && Boolean(afterRun.pendingTreasure) ? 42 : -1
  ),
  'dare:tight_box_vow': ({ before }) => (before.board.length === 6 ? 40 : -1),
  'dare:glass_vow': ({ run, steps }) => (run.hearts === 2 && steps.some(s => s.sourceRef === 'board' && s.coinsDelta >= 3) ? 40 : -1),
  'dare:bombed_chest': ({ run, afterRun, pick }) => (
    pick.some(c => Boolean((c as LabCard).isBombedChest)) && Boolean(afterRun.pendingTreasure) && afterRun.hearts === run.hearts - 1 ? 42 : -1
  ),
  'dare:guillotine_crown': ({ pick, steps }) => (
    pick.some(c => Boolean((c as LabCard).isTrapBomb)) && steps.some(s => s.sourceRef === 'card:trap' && /30%/.test(s.causeText)) ? 42 : -1
  ),
  'dare:clockwork_snare': ({ pick, steps }) => (
    pick.some(c => Boolean((c as LabCard).isTrapBomb)) && steps.some(s => s.sourceRef === 'card:trap' && /Replay/.test(s.causeText)) ? 42 : -1
  ),

  // All 15 Playable Heroes
  'hero:Cairn Turtle': ({ pickSlots, before, after, mine }) => (
    pickSlots.has(4) && Math.round(after.slotPower[4] ?? 0) > Math.round(before.slotPower[4] ?? 0) && mine.length > 0 ? 42 : -1
  ),
  'hero:Emperor Penguin': ({ pick, mine }) => (
    new Set(pick.map(c => c.color)).size === 3 && hasKind(mine, 'laser') ? 42 : -1
  ),
  'hero:Axolotl': ({ n, run, afterRun, steps }) => {
    const echoes = steps.filter(s => s.kind === 'echo' && /Echo (?:Set|Match)/.test(s.sourceName)).length;
    if (afterRun.hearts <= run.hearts || echoes === 0) return -1;
    const healed = afterRun.hearts - run.hearts;
    if (healed !== echoes) return -1;
    return echoes === 1 ? (n === 0 ? 48 : 44) : 38;
  },
  'hero:Monkey': ({ mine }) => (mine.some(s => s.damageDelta > 0) ? 42 : -1),
  'hero:Panda': ({ mine }) => (mine.some(s => s.kind === 'boost' && !s.bad) ? 42 : -1),
  'hero:Crafty Platypus': ({ steps, mine }) => (
    steps.some(s => s.sourceRef === 'board' && s.damageDelta === 0) &&
    steps.some(s => s.kind === 'ricochet') &&
    mine.some(s => s.kind === 'boost' && /×3/.test(s.say ?? s.badge)) ? 42 : -1
  ),
  'hero:March Hare': ({ n, steps }) => (
    n === 2 &&
    !steps.some(s => s.kind === 'echo' && /Echo (?:Set|Match)/.test(s.sourceName)) &&
    steps.some(s => s.sourceRef === 'fighter:March Hare' && /Replay|Hare Salvo/.test(`${s.sourceName} ${s.causeText}`))
      ? 42
      : -1
  ),
  'hero:Sleepy Sloth': ({ mine }) => (mine.some(s => s.kind === 'boost' && !s.bad) ? 42 : -1),
  'hero:Plump Pig': ({ mine }) => (mine.some(s => s.kind === 'boost' && !s.bad) ? 42 : -1),
  'hero:Bandit Raccoon': ({ mine, steps }) => (
    mine.some(s => s.kind === 'boost' && !s.bad) ? (steps.every(s => s.sourceRef === 'board' || s.sourceRef.startsWith('card:') || s.sourceRef === 'fighter:Bandit Raccoon') ? 42 : 24) : -1
  ),
  'hero:Orange Tabby': ({ n, before, mine }) => (
    mine.some(s => s.kind === 'boost' && !s.bad) ? (n === 0 && before.connections.length >= 6 ? 46 : 38) : -1
  ),
  'hero:Sly Fox': ({ before, after, mine, steps }) => {
    const rawLasers = steps.filter(s => s.kind === 'laser');
    const lasers = once(rawLasers);
    if (mine.length === 0 || after.timeLeftMs <= before.timeLeftMs || rawLasers.length < HERO.foxWeaponRepeats) return -1;
    const exactBonus = rawLasers.length === HERO.foxWeaponRepeats ? 6 : 0;
    const uniqueRows = new Set(lasers.map(s => slotKey(s.affectedSlots))).size;
    if (lasers.length === rawLasers.length && uniqueRows >= Math.min(3, HERO.foxWeaponRepeats)) {
      return 44 + exactBonus;
    }
    return 32 + exactBonus;
  },
  'hero:Corgi': ({ before, after, pick, mine }) => (
    pick.some(p => Boolean(before.board.find(c => c.id === p.id)?.isGoldenBall)) &&
    after.board.some(c => Boolean(c.isGoldenBall)) && mine.length > 0 ? 42 : -1
  ),
  'hero:Ember Tiger': ({ before, pick, mine, steps }) => (
    new Set(before.board.map(c => c.color)).size > 1 &&
    pick.every(c => c.color === 'red') &&
    mine.length > 0 &&
    steps.filter(s => s.kind === 'fire').length >= 2 ? 42 : -1
  ),
  'hero:Chill Capybara': ({ pick, mine }) => (
    pick.every(c => c.shape === 'squiggle') && mine.some(s => s.damageDelta > 0) ? 42 : -1
  ),
};

/** Helper trigger beats & pre-boost context beats kept in chronological order so newcomers see cause -> effect. */
const keepContextFor = (ref: SceneRef, told: readonly ChainStep[]): Set<string> => {
  const keep = new Set<string>();
  const addFirst = (pred: (s: ChainStep) => boolean, limit = 1) => {
    let count = 0;
    for (const s of told) {
      if (pred(s)) {
        keep.add(s.id);
        count += 1;
        if (count >= limit) break;
      }
    }
  };

  // Payoff relics needing helper AoE / Link / Echo / Bolt / card-boost trigger beats
  if (
    ref === 'relic:copper-coil' || ref === 'relic:smelt-hammer' ||
    ref === 'relic:shrapnel-loom' || ref === 'relic:iron-bamboo' ||
    ref === 'relic:union-chain-crater' || ref === 'relic:union-confetti-keg'
  ) {
    addFirst(s => s.kind === 'blast' && s.sourceRef !== ref, ref === 'relic:iron-bamboo' ? 2 : 1);
  }
  if (ref === 'relic:smelt-hammer') {
    addFirst(s => s.sourceRef === 'card:steel' && s.kind === 'boost' && s.damageDelta >= 100, 1);
  }
  if (ref === 'relic:fourth-beat') {
    addFirst(s => s.kind === 'laser' && s.sourceRef !== ref, 3);
  }
  if (
    ref === 'relic:prism-shard' || ref === 'relic:optic-focus' || ref === 'relic:laser-mint' ||
    ref === 'relic:union-nova-cannon' || ref === 'relic:union-solar-refinery'
  ) {
    addFirst(s => s.kind === 'laser' && s.sourceRef !== ref);
  }
  if (
    ref === 'relic:bouncer-pin' || ref === 'relic:super-ball' || ref === 'relic:pinball-bombs' ||
    ref === 'relic:kinetic-coil' || ref === 'relic:ricochet-prism'
  ) {
    addFirst(s => s.kind === 'ricochet' && s.sourceRef !== ref);
  }
  if (
    ref === 'relic:pyro-mint' || ref === 'relic:inferno-core' ||
    ref === 'relic:smelters-echo' || ref === 'relic:eternal-flame' ||
    ref === 'relic:union-dragon-forge'
  ) {
    addFirst(s => s.kind === 'fire' && s.sourceRef !== ref);
  }
  if (
    ref === 'relic:link-mender' || ref === 'relic:volatile-tethers' ||
    ref === 'relic:web-conductor' || ref === 'relic:union-pinball-tether'
  ) {
    addFirst(s => s.kind === 'link' && s.sourceRef !== ref);
  }
  if (
    ref === 'relic:echo-mint' || ref === 'relic:chain-reaction' || ref === 'relic:high-tide' ||
    ref === 'relic:union-mirage-chorus' || ref === 'relic:union-sonic-boom'
  ) {
    addFirst(s => s.kind === 'echo' && /Echo (?:Set|Match)/.test(s.sourceName));
  }
  if (ref === 'relic:high-tide') {
    addFirst(s => s.kind === 'boost' && s.sourceRef === 'weapon:echo-stone' && !s.bad);
  }
  if (ref === 'relic:union-frostbite-shiv') {
    addFirst(s => s.sourceRef !== 'board' && s.sourceRef !== ref && (Boolean(s.isCrit) || /^CRIT/.test(s.causeText) || s.sourceRef === 'weapon:keen-dagger'));
  }
  if (ref === 'relic:storm-capacitor') {
    addFirst(s => s.kind === 'bolt' && s.sourceRef !== ref);
  }
  if (ref === 'relic:pressure-cooker') {
    addFirst(s => s.sourceRef === 'weapon:trash-compactor');
  }
  if (ref === 'relic:mirror-echo' || ref === 'weapon:clone-mirror:B') {
    addFirst(s => s.sourceRef === 'card:same');
  }
  if (ref === 'relic:unique-purist') {
    addFirst(s => s.sourceRef === 'card:different');
  }
  if (ref === 'relic:living-mountain' || ref === 'relic:omega-anvil') {
    addFirst(s => s.sourceRef === 'card:spots');
  }
  if (ref === 'relic:count-cadence') {
    addFirst(s => s.sourceRef === 'card:count');
  }
  if (ref === 'relic:kintsugi-gold') {
    addFirst(s => s.sourceRef === 'card:glass');
  }
  if (ref === 'relic:tardigrade-shell') {
    addFirst(
      s =>
        s.sourceRef === 'relic:tardigrade-shell' ||
        s.sourceRef === 'card:trap' ||
        s.sourceRef === 'card:spike' ||
        /spike/i.test(`${s.sourceName} ${s.causeText}`),
      2,
    );
  }
  if (ref === 'weapon:wild-card' || ref === 'weapon:wild-card:B') {
    addFirst(s => s.sourceRef === 'card:wild');
  }
  if (ref === 'weapon:echo-stone') {
    addFirst(s => s.sourceRef === 'weapon:echo-stone' && Boolean(s.bad));
  }
  if (ref === 'weapon:war-drum:B') {
    addFirst(s => s.sourceRef !== 'board' && (Boolean(s.isCrit) || /^CRIT/.test(s.causeText)));
  }
  if (ref === 'weapon:snowball:A' || ref === 'weapon:aegis-ward:B') {
    addFirst(s => s.kind === 'blast');
  }
  if (ref === 'weapon:magnet:A' || ref === 'weapon:rally-horn:A' || ref === 'weapon:rally-horn:B' || ref === 'weapon:crossbow-sight:B') {
    addFirst(s => s.kind === 'laser');
  }
  if (ref === 'weapon:prism-compass:A') {
    addFirst(s => s.kind === 'echo' && /Echo (?:Set|Match)/.test(s.sourceName));
  }
  if (ref === 'weapon:prism-compass:B') {
    addFirst(s => s.kind === 'laser', 3);
    addFirst(s => s.kind === 'blast', 3);
  }
  if (ref === 'weapon:understudy') {
    addFirst(s => s.sourceRef === 'weapon:blast-powder' && s.kind === 'blast', 1);
  }
  if (ref === 'weapon:understudy:B') {
    addFirst(s => s.sourceRef === 'weapon:prismatic-ray' && s.kind === 'laser', 1);
  }
  if (ref === 'weapon:understudy:A') {
    addFirst(s => s.sourceRef === 'weapon:blast-powder' && s.kind === 'blast', 1);
    addFirst(s => s.sourceRef === 'weapon:flint-spark' && s.kind === 'fire', 1);
  }
  if (ref === 'hero:Crafty Platypus') {
    addFirst(s => s.kind === 'ricochet' || s.sourceRef === 'weapon:chaos-shard', 1);
  }
  if (ref === 'hero:Sly Fox') {
    addFirst(s => s.kind === 'laser', HERO.foxWeaponRepeats);
  }
  if (ref === 'hero:Ember Tiger') {
    addFirst(s => s.kind === 'fire', 3);
  }
  if (ref === 'hero:Cairn Turtle') {
    addFirst(s => s.sourceRef === 'card:spots', 1);
  }
  if (ref === 'hero:Orange Tabby') {
    addFirst(s => s.kind === 'link', 3);
  }

  return keep;
};

const weigh = (steps: readonly ChainStep[], refs: readonly string[], pick: ReadonlySet<number>, allowBad = false): number => {
  const mine = steps.filter(s => isMine(s, refs) && (allowBad || isGift(s)));
  if (!mine.length) return -1;
  const others = steps.length - mine.length;
  const shows = mine.some(s => s.affectedSlots.some(i => !pick.has(i)));
  const pays = mine.some(s => s.damageDelta > 0 || s.coinsDelta > 0 || (s.gains?.length ?? 0) > 0);
  const again = mine.length - once(mine).length;
  return 20 - again * 3 + (shows ? 8 : 0) + (pays ? 10 : 0) + Math.min(3, mine.length) * 2 - others - Math.max(0, mine.length - MAX_BEATS) * 2;
};

/** Where a scene is found again: all traits or two, which setup, which seed, after how many Matches, which Match. */
export type SceneRecipe = readonly [traits: 0 | 1, setup: number, seed: number, matches: number, pick: number];

const MATCHES = 8, TRIES = 12, GOOD_ENOUGH = 42;

/** The line of a Link can only be seen when there is a card between its two ends. */
const seesLink = (f: LabFightState, pick: readonly Card[]): boolean => f.connections.length === 1 && f.connections.some(l => {
  const [a, b] = [l.positionA, l.positionB];
  const far = Math.max(Math.abs(Math.floor(a / 3) - Math.floor(b / 3)), Math.abs((a % 3) - (b % 3))) > 1;
  return far && [a, b].filter(i => pick.some(c => c.id === f.board[i]?.id)).length === 1;
});

/** One changed card in the Match, so the demo shows what the card says and not three times that. Steel lies beside it. */
const showsOne = (ref: SceneRef, pick: readonly Card[], board: readonly Card[]): boolean =>
  ref === 'craft:craft-steel-2' ? board.filter(isCrafted).length === 1 : pick.filter(isCrafted).length === 1;

/** Slots holding special cards we want to make sure appear in candidate Matches (not skipped by `limit: 12`). */
const prioritySlotsOf = (fight: LabFightState): Set<number> => {
  const out = new Set<number>();
  if (fight.hiddenChestSlot != null) out.add(fight.hiddenChestSlot);
  if (fight.cairnSlot != null) out.add(fight.cairnSlot);
  fight.board.forEach((c, i) => {
    if (
      c.isCursedChest || c.isBombedChest || c.isTrapBomb || c.isTrapSpike ||
      c.isGoldenBall || c.twinOf ||
      c.bounty || c.orchardKind || c.goldenEgg || c.isMirrorSplitter ||
      c.marked || c.magnet || c.isWild || c.wildMask || c.holo ||
      (c.material && c.material !== 'paper') || c.stamps?.length || c.retriggerCount ||
      (c.stickyCharges ?? 0) > 1 || c.bonusMoney
    ) out.add(i);
  });
  return out;
};

/** Deterministic candidate Matches that prioritize special cards on the board so slot 8..11 cards are never missed. */
const candidateMatches = (fight: LabFightState): Card[][] => {
  const prio = prioritySlotsOf(fight);
  if (prio.size === 0) return findValidLabSets(fight.board, fight.activeAttributes, { limit: TRIES });
  const prioIds = new Set([...prio].map(i => fight.board[i]?.id).filter(Boolean));
  const all = findValidLabSets(fight.board, fight.activeAttributes, { limit: 160 });
  const hit: Card[][] = [];
  const rest: Card[][] = [];
  for (const s of all) {
    if (s.some(c => prioIds.has(c.id))) {
      if (hit.length < TRIES) hit.push(s);
    } else if (rest.length < 6) {
      rest.push(s);
    }
    if (hit.length >= TRIES && rest.length >= 6) break;
  }
  return [...hit, ...rest];
};

const KEEP_CLOCK_REFS: ReadonlySet<string> = new Set([
  'dare:hourglass_hoard',
  'craft:craft-time-3',
  'relic:union-sonic-boom',
  'hero:Sly Fox',
  'relic:tempo-engine',
  'relic:lightning-tail',
  'relic:power-nap',
  'weapon:wild-card',
  'weapon:wild-card:A',
  'weapon:wild-card:B',
]);

/** Fold dropped pre-boost sibling `step.id + '-b*'` deltas into any kept non-boost beat so subsequent ×N boosts stay mathematically honest. */
const syncStepBoosts = (step: ChainStep, told: readonly ChainStep[], keptIds: ReadonlySet<string>): ChainStep => {
  if (step.kind === 'boost') return step;
  const boosts = told.filter(s => s.id.startsWith(`${step.id}-b`));
  if (boosts.length === 0) return step;
  const firstKeptIdx = boosts.findIndex(b => keptIds.has(b.id));
  const dropped = firstKeptIdx === -1 ? boosts : boosts.slice(0, firstKeptIdx);
  const droppedDelta = dropped.reduce((sum, b) => sum + b.damageDelta, 0);
  if (droppedDelta === 0) return step;
  return { ...step, damageDelta: Math.max(0, Math.round(step.damageDelta + droppedDelta)) };
};

/** Keep `core.damageDelta` & `core.badge` honest whenever `tellChain` split off Match boosts/penalties that aren't shown as beats. */
const syncCore = (core: ChainStep, told: readonly ChainStep[], itemBeats: readonly ChainStep[]): ChainStep => {
  const keptIds = new Set(itemBeats.map(b => b.id));
  const synced = syncStepBoosts(core, told, keptIds);
  const explainsCoins = itemBeats.some(b =>
    b.sourceRef === 'card:gold' || b.sourceRef === 'card:pays' || b.sourceRef === 'relic:prism-veil'
  );
  const coinsDelta = explainsCoins ? 0 : synced.coinsDelta;
  const badge = `${synced.damageDelta} damage${coinsDelta >= 3 ? ` · +${Math.round(coinsDelta)}¢` : ''}`;
  return { ...synced, coinsDelta, badge };
};

/** Plays one game for the item and hands out every Match that could be shown. */
const play = (
  ref: SceneRef,
  asked: Asked,
  [traits, setupAt, seed]: readonly [0 | 1, number, number],
  look: (score: number, scene: () => ItemScene, recipe: SceneRecipe) => boolean,
  only?: readonly [number, number],
): void => {
  const setup = asked.setups[setupAt];
  if (!setup) return;
  const wants = markWanted(ref);
  const keepTraps = Boolean(setup.dare || setup.spike);
  const keepClock = KEEP_CLOCK_REFS.has(ref);
  const calmOpts = { keepChest: setup.keepChest, keepTraps };
  let { run, fight } = open(setup, seed * 97, traits === 1);
  const specialCheck = SPECIAL_CHECK[ref];
  const needsGrow =
    ref.startsWith('weapon:bonsai-sapling') || ref.startsWith('weapon:greedy-chest') ||
    ref === 'weapon:golden-goose:B' || ref === 'relic:prism-chrysalis' || ref === 'relic:harvest-scythe' ||
    ref === 'relic:union-ironwood-grove';

  for (let n = 0; n <= (only?.[0] ?? MATCHES - 1); n++) {
    const stepMs = ref === 'hero:Sly Fox' ? 2500 : (seed % 2 ? 4200 : 6500);
    const now = calm({ ...fight, elapsedMs: fight.elapsedMs + stepMs }, calmOpts);
    const matches: Card[][] = candidateMatches(now);
    let next: ReturnType<typeof resolveLabMatch> | null = null;
    let nextSafe = false;
    for (let i = 0; i < matches.length; i++) {
      const pick = matches[i];
      const wanted = !only || (only[0] === n && only[1] === i);
      const skipsUngrown = needsGrow && !pick.some(c => Boolean((c as LabCard).orchardKind || (c as LabCard).goldenEgg));
      if (!wanted && next && (!needsGrow || nextSafe)) continue;
      let res = resolveLabMatch(run, now, pick);
      if (!res.valid) continue;
      // Fallback for pre-merge engine where `resyncBoardMetadataSlots` clears `lethalTrap`/`bombedChest` before `resolveCrimsonDareOnMatch`.
      if (setup.dare && (setup.dare === 'bombed_chest' || setup.dare === 'guillotine_crown' || setup.dare === 'clockwork_snare')) {
        const beforeRt = (now as LabFightState & { dareRuntime?: LabCrimsonDareRuntimeState }).dareRuntime;
        const matchedTrap = beforeRt && (
          (beforeRt.bombedChest && pick.some(c => c.id === beforeRt.bombedChest!.cardId || Boolean((c as LabCard).isBombedChest))) ||
          (beforeRt.lethalTrap && pick.some(c => c.id === beforeRt.lethalTrap!.cardId))
        );
        const alreadyResolved = Boolean(res.run.pendingTreasure) || res.steps.some(s => s.sourceRef === 'card:trap');
        if (matchedTrap && !alreadyResolved) {
          const dSlots = pick.map(c => now.board.findIndex(b => b.id === c.id)).filter(idx => idx >= 0);
          const dRes = resolveCrimsonDareOnMatch(
            res.run,
            res.fight,
            beforeRt,
            { matchedSlots: dSlots, matchedCards: pick as LabCard[], isEcho: false, foeDefeated: false, heroId: run.fighter },
            setup.difficulty ?? 'challenging',
            createSeededDeckRng(seed * 31 + n + 7),
          );
          const trapSteps: ChainStep[] = dRes.trapsDefused.length > 0 ? [{
            id: `dare-trap-${n}`,
            kind: 'prism',
            sourceRef: 'card:trap',
            sourceName: 'Trap Defused!',
            icon: setup.dare === 'clockwork_snare' ? 'lorc/time-trap' : 'lorc/guillotine',
            accent: '#DC2626',
            causeText: dRes.bonusDmgPctGranted > 0
              ? `Defused the Trap: +${dRes.bonusDmgPctGranted}% climb damage!`
              : `Beat the Trap: Replay on ${dRes.retriggerStampsGranted} deck cards!`,
            badge: dRes.bonusDmgPctGranted > 0 ? `+${dRes.bonusDmgPctGranted}% damage!` : `+${dRes.retriggerStampsGranted} Replay!`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: dSlots,
            vfx: 'starburst',
            highlightAttr: 'board',
            sound: 'rainbow',
          }] : [];
          res = {
            ...res,
            run: {
              ...dRes.run,
              ...(dRes.treasuresGranted > 0 && !dRes.run.pendingTreasure
                ? { pendingTreasure: { id: 'dare-chest', floor: dRes.run.floor, slotIndex: dSlots[0] ?? 4, peakRarity: 2 as const, choices: [], skipCoins: 25 } }
                : null),
            },
            fight: { ...dRes.fight, dareRuntime: dRes.dareRuntime } as LabFightState,
            steps: [...res.steps, ...trapSteps],
          };
        }
      }
      if (!next || (needsGrow && skipsUngrown && !nextSafe)) {
        next = res;
        nextSafe = skipsUngrown;
      }
      if (!wanted) continue;
      const playing = run;
      const told = tellWithRun(res.steps, playing);
      const pickSlots = new Set(pick.map(c => now.board.findIndex(b => b.id === c.id)));
      const mine = told.filter(s => isMine(s, asked.refs) && (asked.allowBad || isGift(s)));
      const afterCalm = calm(res.fight, { ...calmOpts, keepClock });
      const ctx: CheckCtx = { ref, before: now, after: afterCalm, run: playing, afterRun: res.run, pick, pickSlots, steps: told, mine, n };

      let score = -1;
      if (asked.in) {
        // Wild Stamp shows a pick that would miss WITHOUT the stamped wild trait (the rule coach honours `wildMask`).
        score = pick.filter(asked.in).length === 1 && (ref !== 'craft:craft-wild-2' || missOf(pick.map(c => ({ ...c, wildMask: undefined })), now.activeAttributes)) ? GOOD_ENOUGH : 0;
      } else if (asked.all) {
        score = asked.all(pick, now.board) ? GOOD_ENOUGH : 0;
      } else if (specialCheck) {
        const sBonus = specialCheck(ctx);
        if (sBonus >= 0) {
          const baseW = mine.length > 0 ? weigh(told, asked.refs, pickSlots, asked.allowBad) : 0;
          score = Math.max(1, baseW) + sBonus + (seesLink(now, pick) ? 4 : 0);
        }
      } else {
        score = weigh(told, asked.refs, pickSlots, asked.allowBad) + (seesLink(now, pick) ? 4 : 0);
      }

      if (score <= 0) continue;
      if (wants && !now.board.some(c => CARD_MARKS[wants].on(c) && pick.some(p => p.id === c.id))) continue;
      if (setup.deck && ref.startsWith('craft:') && !showsOne(ref, pick, now.board)) continue;

      const scene = (): ItemScene => {
        const rawCore = ref === 'hero:Crafty Platypus'
          ? told.find(s => s.sourceRef === 'board')
          : told.find(s => s.sourceRef === 'board' && s.damageDelta > 0);
        const keepCtxIds = keepContextFor(ref, told);
        let rawItemBeats: ChainStep[];
        if (ref === 'relic:treasure-map' || ref === 'relic:dread-banner') {
          rawItemBeats = once(told.filter(s => /Hidden Treasure Chest/.test(s.causeText))).slice(0, 1);
        } else if (ref === 'relic:harvest-scythe') {
          const hsHit = once(told.filter(s => /Harvest Scythe/.test(s.causeText)))[0];
          rawItemBeats = hsHit
            ? once(told.filter(s => s.id === hsHit.id || (s.id.startsWith(`${hsHit.id}-b`) && s.sourceRef === 'relic:harvest-scythe')))
            : [];
        } else if (ref === 'relic:power-nap') {
          const deduped = once(mine);
          rawItemBeats = [
            ...deduped.filter(s => s.kind !== 'boost'),
            ...deduped.filter(s => s.kind === 'boost'),
          ];
        } else {
          const ownSet = new Set(mine.map(s => s.id));
          rawItemBeats = once(told.filter(s => ownSet.has(s.id) || keepCtxIds.has(s.id)));
          if (ref === 'relic:union-dragon-forge') {
            rawItemBeats = [
              ...rawItemBeats.filter(s => s.kind === 'fire' && s.sourceRef !== ref),
              ...rawItemBeats.filter(s => !(s.kind === 'fire' && s.sourceRef !== ref)),
            ];
          }
          if (ref === 'relic:web-conductor' || ref === 'relic:union-pinball-tether') {
            rawItemBeats = [
              ...rawItemBeats.filter(s => s.kind === 'link' && s.sourceRef !== ref),
              ...rawItemBeats.filter(s => !(s.kind === 'link' && s.sourceRef !== ref)),
            ];
          }
          if (ref === 'relic:count-cadence' && rawCore) {
            const coreBoosts = rawItemBeats.filter(s => s.id.startsWith(`${rawCore.id}-b`));
            const rest = rawItemBeats.filter(s => !s.id.startsWith(`${rawCore.id}-b`));
            rawItemBeats = [...coreBoosts, ...rest];
          }
          if (ref === 'relic:fourth-beat') {
            rawItemBeats = [
              ...rawItemBeats.filter(s => s.sourceRef === 'relic:fourth-beat' && s.kind !== 'boost'),
              ...rawItemBeats.filter(s => !(s.sourceRef === 'relic:fourth-beat' && s.kind !== 'boost')),
            ];
          }
        }
        const foldedBeats = foldReplayBoosts(rawItemBeats);
        const keptBeatIds = new Set(foldedBeats.map(b => b.id));
        const syncedItemBeats = foldedBeats.map(b => (isReplayStep(b) ? b : syncStepBoosts(b, told, keptBeatIds)));
        const itemBeats = compactBarrage(syncedItemBeats, MAX_BEATS);
        const core = rawCore ? syncCore(rawCore, told, itemBeats) : undefined;
        const beats = [...(core && !itemBeats.some(b => b.id === core.id) ? [core] : []), ...itemBeats];
        const helperWeapons = setup.slots
          ? []
          : setup.weapons.filter(w => !ref.startsWith(`weapon:${w}`) && !(setup.fighter === 'Bandit Raccoon'));
        const helperRelics = setup.relics.filter(r => ref !== `relic:${r}`);
        return {
          ref,
          before: now,
          run: playing,
          pick,
          beats,
          after: afterCalm,
          afterRun: res.run,
          helpers: [...helperWeapons, ...helperRelics],
        };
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

/** Synchronous check whether a pre-baked real-engine demo exists for this ref (prevents words-only layout flicker). */
export const hasDemoScene = (ref: SceneRef): boolean => Boolean(RECIPES[ref]);

/** The item at work, or null for one that does nothing on a board (the Shop, Luck, between floors). */
export const itemScene = (ref: SceneRef): ItemScene | null => (RECIPES[ref] ? sceneFrom(ref, RECIPES[ref]) ?? searchItemScene(ref)?.scene ?? null : null);

/** What lies on these cards. A Chest holds coins too, and that is not what you look for. */
const marksOn = (cards: readonly LabCard[]): CardMarkId[] => {
  const ids = CARD_MARK_IDS.filter(id => cards.some(CARD_MARKS[id].on));
  return ids.length > 1 ? ids.filter(id => id !== 'coins') : ids;
};
/** Things that grow while you leave them alone. */
const GROWS: ReadonlySet<CardMarkId> = new Set(['chest', 'egg', 'tree', 'nest', 'chrysalis']);
const both = (ids: readonly CardMarkId[]): string => ids.map(id => CARD_MARKS[id].one).join(' and ');

const plain = (n: number): string => Math.round(n).toLocaleString('en-US');
const EASED: Readonly<Record<string, string>> = { shape: 'Shape', color: 'Color', number: 'Count', shading: 'Shading' };
const COLOR_WORD: Readonly<Record<Color, string>> = { red: 'Orange', green: 'Blue', purple: 'Purple' };
const SHAPE_PLURAL: Readonly<Record<Shape, string>> = { oval: 'circles', diamond: 'triangles', squiggle: 'bolts' };

export interface SceneLook {
  /** Drawn in front of the first words, as on the board. */
  looks: readonly MarkLook[];
  /** What is on the cards of the Match. */
  inSet: readonly CardMarkId[];
  /** While the board lies there. */
  first: string;
  /** While the three cards are picked. */
  picks: string;
}

/**
 * Pure hop-limited BFS matching `BoardLinkTethers.getReachableWithinHops` & `engine.ts:snapConnectedComponents`
 * (kept pure in `itemScene.ts` so Node scripts like `write-item-scenes.ts` never import React Native / SVG).
 */
const countReachableLinkEdges = (
  connections: readonly { positionA: number; positionB: number }[],
  seedSlots: Iterable<number>,
  maxHops = 1,
): number => {
  const reachableSlots = new Set<number>(seedSlots);
  const reachableEdges = new Set<number>();
  if (connections.length === 0 || maxHops <= 0 || reachableSlots.size === 0) return 0;
  let frontier = [...reachableSlots];
  for (let hop = 0; hop < maxHops && frontier.length > 0; hop++) {
    const nextFrontier: number[] = [];
    for (const cur of frontier) {
      for (let i = 0; i < connections.length; i++) {
        const edge = connections[i];
        if (edge.positionA === cur) {
          reachableEdges.add(i);
          if (!reachableSlots.has(edge.positionB)) {
            reachableSlots.add(edge.positionB);
            nextFrontier.push(edge.positionB);
          }
        } else if (edge.positionB === cur) {
          reachableEdges.add(i);
          if (!reachableSlots.has(edge.positionA)) {
            reachableSlots.add(edge.positionA);
            nextFrontier.push(edge.positionA);
          }
        }
      }
    }
    frontier = nextFrontier;
  }
  return reachableEdges.size;
};

/** What there is to see before the Match is made: the mark on a card, the spot or the line that the item is about. */
export const sceneLook = ({ ref, before, run, pick }: Pick<ItemScene, 'ref' | 'before' | 'run' | 'pick'>): SceneLook => {
  const view = boardViewOf(run, before);
  const linkMaxHops = (view as { linkMaxHops?: number }).linkMaxHops ?? (getLabWeaponEvoBranch(run, 'link-stone') === 'A' ? 2 : 1);
  const words = bulletsOf(ref)?.words ?? [];
  const isPicked = (c: LabCard | undefined): boolean => Boolean(c && pick.some(p => p.id === c.id));
  const pickedSlotSet = new Set(before.board.map((c, i) => (isPicked(c) ? i : -1)).filter(i => i >= 0));
  const pickedCards = before.board.filter(isPicked);
  const inSet = marksOn(pickedCards).slice(0, 2);
  const left = marksOn(before.board.filter(c => !isPicked(c))).filter(id => id !== 'coins' && !inSet.includes(id));
  const grows = left.filter(id => GROWS.has(id)).slice(0, 1);
  const match = 'You pick 3 cards: a Match';
  const picks = inSet.length ? `${match} with ${both(inSet)}!` : grows.length ? `You pick 3 cards and leave ${both(grows)}.` : `${match}!`;

  if (before.hiddenChestSlot != null) {
    return {
      looks: [HIDDEN_CHEST_LOOK],
      inSet,
      first: 'A Treasure Chest is hiding behind this glowing card.',
      picks: `${match} with the hidden Chest!`,
    };
  }

  // Board-size & hero-specific intros
  if (ref === 'weapon:field-stone') {
    return { looks: [BOARD_LOOK], inSet, first: 'There are 15 cards on this board instead of 12.', picks };
  }
  if (ref === 'weapon:field-stone:A') {
    return { looks: [BOARD_LOOK], inSet, first: 'There are 18 cards on this board instead of 12.', picks };
  }
  if (ref === 'weapon:field-stone:B') {
    return { looks: [BOARD_LOOK, CARD_MARKS.sticky], inSet, first: '15 Sticky cards: clear them to grow lasting damage.', picks };
  }
  if (ref === 'weapon:trash-compactor' || ref === 'weapon:trash-compactor:A' || ref === 'relic:cramped-dynamite' || ref === 'relic:pressure-cooker') {
    return { looks: [BOARD_LOOK], inSet, first: 'Only 9 cards fit on this tight board.', picks };
  }
  if (ref === 'dare:tight_box_vow' || ref === 'weapon:trash-compactor:B') {
    return { looks: [BOARD_LOOK], inSet, first: 'Only 6 cards fit on this small board.', picks };
  }
  if (ref === 'relic:unique-snowball') {
    return { looks: [BOARD_LOOK], inSet, first: 'This smaller 10-card board grows your Blast damage.', picks };
  }
  if (ref === 'relic:silver-bullet') {
    return { looks: [], inSet, first: 'This fight is against an Elite foe.', picks };
  }
  if (ref === 'relic:top-banana') {
    return { looks: [MIRROR_SEAM_LOOK], inSet, first: 'Pick a side card last to pop the card across from it.', picks };
  }
  if (ref === 'craft:craft-repaint-8') {
    return { looks: [], inSet, first: 'Many cards in your deck were painted Orange.', picks: 'You pick 3 Orange cards: a Match!' };
  }
  if (ref === 'craft:craft-bolt-8') {
    return { looks: [], inSet, first: 'Many cards in your deck were turned into bolts.', picks: 'You pick 3 bolt cards: a Match!' };
  }
  if (ref === 'craft:craft-tile-power') {
    return { looks: [POWER_LOOK], inSet, first: `This spot has +${ITEM.tileAnvil.damage} damage all climb.`, picks };
  }
  if (ref === 'craft:craft-wild-2' || (ref === 'weapon:wild-card:A' && pickedCards.some(c => Boolean(c.wildMask && !c.isWild)))) {
    const wc = pickedCards.find(c => Boolean(c.wildMask && !c.isWild));
    const m = wc?.wildMask;
    if (m?.color) {
      return {
        looks: [],
        inSet,
        first: 'A rainbow-colored card counts as any color you need.',
        picks: 'You pick 3 cards: the Wild color finishes the Match!',
      };
    }
    if (m?.number) {
      return {
        looks: [],
        inSet,
        first: 'A Wild-count card counts as any number of shapes you need.',
        picks: 'You pick 3 cards: the Wild count finishes the Match!',
      };
    }
    if (m?.shading) {
      return {
        looks: [],
        inSet,
        first: 'A Wild-shading card counts as any fill you need.',
        picks: 'You pick 3 cards: the Wild shading finishes the Match!',
      };
    }
    return {
      looks: [],
      inSet,
      first: 'A star-shaped card counts as any shape you need.',
      picks: 'You pick 3 cards: the Wild shape finishes the Match!',
    };
  }
  if (ref === 'relic:tardigrade-shell') {
    return { looks: [TRAP_SPIKE_LOOK], inSet, first: 'This is a Spike Trap. Your Shield will block it.', picks };
  }
  if (ref === 'relic:phoenix-feather' || ref === 'relic:nine-lives') {
    return { looks: [TRAP_SPIKE_LOOK], inSet, first: 'At 1 heart, matching a Spike Trap knocks you out.', picks };
  }
  if (ref === 'dare:glass_vow') {
    return { looks: [], inSet, first: 'Only 2 hearts and no Shields, for extra coins!', picks };
  }

  // Hero intros
  if (ref === 'hero:Cairn Turtle') {
    return { looks: [SPOT_STAMPS.cairn], inSet, first: 'This crowned middle spot grows every time you use it.', picks: `${match} using the middle spot!` };
  }
  if (ref === 'hero:Emperor Penguin') {
    return { looks: [], inSet, first: 'Match 3 different colors (a Rainbow) to fire a free Laser.', picks: 'You pick a Rainbow Match!' };
  }
  if (ref === 'hero:Axolotl') {
    return { looks: [], inSet, first: 'You are hurt — every free Echo heals 1 heart!', picks };
  }
  if (ref === 'hero:Monkey') {
    return { looks: [MIRROR_SEAM_LOOK], inSet, first: 'Match a side card and the card across from it pops too!', picks };
  }
  if (ref === 'hero:Panda') {
    return { looks: [], inSet, first: 'Panda carries only 3 weapons, so every hit is huge!', picks };
  }
  if (ref === 'hero:Crafty Platypus') {
    return { looks: [], inSet, first: 'Plain Matches deal 0 — weapons and items deal ×3!', picks };
  }
  if (ref === 'hero:March Hare') {
    return { looks: [], inSet, first: `On every 3rd Match, March Hare fires everything ${HERO.hareSalvoReplays} times!`, picks };
  }
  if (ref === 'hero:Sleepy Sloth') {
    return { looks: [], inSet, first: 'You waited 4 seconds before making this Match.', picks };
  }
  if (ref === 'hero:Plump Pig') {
    return { looks: [], inSet, first: `With ${run.coins} coins saved, every Match hits harder!`, picks };
  }
  if (ref === 'hero:Bandit Raccoon') {
    return { looks: [], inSet, first: 'Each weapon level on your belt boosts all your damage!', picks };
  }
  if (ref === 'hero:Orange Tabby') {
    const linkCount = before.connections.length;
    const tiedCount = countReachableLinkEdges(before.connections, pickedSlotSet, linkMaxHops);
    return {
      looks: linkCount > 0 ? [LINK_LOOK] : [],
      inSet,
      first: linkCount > 0
        ? `Orange Tabby starts with 12 hearts, ${linkCount} Links, and hits much harder!`
        : 'Orange Tabby starts with 12 hearts and hits much harder!',
      picks: tiedCount === 1
        ? `${match} popping a Link!`
        : tiedCount > 1
          ? `${match} popping ${tiedCount} Links!`
          : picks,
    };
  }
  if (ref === 'hero:Sly Fox') {
    return { looks: [], inSet, first: `Match quickly under ${FAST_S} seconds to fire weapons ${HERO.foxWeaponRepeats} times!`, picks };
  }
  if (ref === 'hero:Corgi') {
    return { looks: [CARD_MARKS.golden_ball], inSet, first: 'Look for the golden ball badge on one card!', picks: `${match} with the golden ball!` };
  }
  if (ref === 'hero:Ember Tiger') {
    return { looks: [], inSet, first: 'Match 3 Orange cards to start 3 free Fires!', picks: 'You pick 3 Orange cards: a Match!' };
  }
  if (ref === 'hero:Chill Capybara') {
    return { looks: [], inSet, first: 'Match 3 bolt cards to zap every other bolt on the board!', picks: 'You pick 3 bolt cards: a Match!' };
  }

  // Off-board precondition intros (`NEEDS`, Big-Brain sequences, Shields, fast Matches, coins, deck state)
  if (ref === 'relic:devils-bargain') {
    const missing = Math.max(1, run.maxHearts - run.hearts);
    const perHeart = Number(/\+(\d+)/.exec(LAB_RELIC_MAP.get('devils-bargain')?.bridgeLabel ?? '')?.[1] ?? 12);
    return { looks: [], inSet, first: `You are missing ${missing} hearts — +${perHeart} base plus +${perHeart} per lost heart!`, picks };
  }
  if (ref === 'relic:blood-pact') {
    return { looks: [], inSet, first: `At ${run.hearts} of ${run.maxHearts} hearts, your Matches hit harder and Crit more.`, picks };
  }
  if (ref === 'relic:immortal-bloom') {
    return { looks: [], inSet, first: 'At full hearts, you get bonus Crit and Echo chances.', picks };
  }
  if (ref === 'relic:power-nap') {
    return { looks: [], inSet, first: 'You waited 4 seconds before making this Match.', picks };
  }
  if (ref === 'relic:ascending-ladder') {
    return { looks: [], inSet, first: 'After matching 1 and 2 different traits, match 3 different traits to finish the ladder!', picks };
  }
  if (ref === 'relic:color-waltz') {
    return { looks: [], inSet, first: 'After Orange and Blue Matches, match 3 Purple cards next!', picks };
  }
  if (ref === 'relic:shape-carousel') {
    return { looks: [], inSet, first: 'After circles and triangles, match 3 bolt cards next!', picks };
  }
  if (ref === 'relic:count-cadence') {
    return { looks: [], inSet, first: 'After matching 1s and 2s, match three 3s to replay 3 times!', picks };
  }
  if (ref === 'relic:chameleon-crown') {
    return { looks: [], inSet, first: 'After 3 Rainbows in a row, 1 more completes the streak!', picks: 'You pick a Rainbow Match!' };
  }
  if (ref === 'relic:five-star-genius') {
    return { looks: [], inSet, first: 'After 2 all-different Matches, 1 more completes the streak!', picks: 'You pick 3 cards with nothing the same!' };
  }
  if (ref === 'relic:clarity-lens') {
    return { looks: [], inSet, first: 'Every 3rd Match on 3+ traits turns one trait off for 2 Matches!', picks };
  }
  if (ref === 'relic:heavy-purse') {
    return { looks: [], inSet, first: 'You hold a full purse of coins — every Match deals extra damage!', picks };
  }
  if (ref === 'relic:shield-mint') {
    return { looks: [], inSet, first: 'At full hearts, every 2nd Match gives you +1 Shield!', picks };
  }
  if (ref === 'relic:medic-pouch') {
    return { looks: [], inSet, first: `At ${run.hearts} of ${run.maxHearts} hearts, every 5th Match heals 1 heart!`, picks };
  }
  if (ref === 'relic:heart-siphon') {
    return { looks: [], inSet, first: `At ${run.hearts} of ${run.maxHearts} hearts, every 3rd lucky hit heals 1 heart!`, picks };
  }
  if (ref === 'relic:crit-shrapnel') {
    return { looks: [], inSet, first: 'After 1 lucky hit earlier, the 2nd lucky hit fires a free Blast!', picks };
  }
  if (ref === 'relic:overheal-cannon') {
    return { looks: [], inSet, first: 'At full hearts, healing fires a free Blast instead!', picks };
  }
  if (ref === 'relic:fourth-beat') {
    return { looks: [], inSet, first: 'On every 4th Match, you always land a lucky hit and weapons fire 3 times!', picks };
  }
  if (ref === 'relic:smelters-echo') {
    return { looks: [], inSet, first: 'Burning 10 cards builds lasting Echo chance for the whole climb!', picks };
  }
  if (ref === 'relic:eternal-flame') {
    return { looks: [], inSet, first: 'After 3 Fires earlier, the 4th Fire burns the whole board!', picks };
  }
  if (ref === 'relic:high-tide') {
    return { looks: [], inSet, first: 'Every Echo item you own makes your free Echo Matches hit harder!', picks };
  }
  if (ref === 'relic:powder-purse') {
    return { looks: [], inSet, first: 'With 180 coins earned this climb, every Match gets extra Blasts!', picks };
  }
  if (ref === 'relic:coin-beam') {
    return { looks: [], inSet, first: 'With 180 coins earned this climb, every Match gets extra Lasers!', picks };
  }
  if (ref === 'relic:gilded-ember') {
    return { looks: [], inSet, first: 'With 180 coins earned this climb, every Match gets extra Fires!', picks };
  }
  if (ref === 'relic:golden-catalyst') {
    return { looks: [], inSet, first: 'With 400 coins earned this climb, your Echo chance grows!', picks };
  }
  if (ref === 'relic:bolt-surge') {
    return { looks: [], inSet, first: 'With 30 Bolt damage built up, Blast and Echo chances grow!', picks };
  }
  if (ref === 'relic:slim-deck-blade') {
    return { looks: [], inSet, first: 'Your deck is 10 cards slimmer — every Match hits much harder!', picks };
  }
  if (ref === 'relic:gilded-deck') {
    return { looks: [], inSet, first: 'Your deck holds upgraded Holo cards — boosting every Match!', picks };
  }
  if (ref === 'relic:money-cannon') {
    return { looks: [], inSet, first: 'Every 15 coins you earn fires a Cannon shot!', picks };
  }
  if (ref === 'relic:flawless-crystal') {
    return { looks: [], inSet, first: 'Clean Matches in a row make every Match hit harder!', picks };
  }
  if (
    before.shields > 0 && (
      ref === 'relic:aegis-nova' || ref === 'relic:bulwark-bash' ||
      ref.startsWith('weapon:aegis-ward') ||
      ref === 'relic:union-bulwark-anvil' || ref === 'relic:union-crushed-bulwark'
    )
  ) {
    return {
      looks: [],
      inSet,
      first: `You hold ${before.shields} Shield${before.shields === 1 ? '' : 's'} going into this Match.`,
      picks,
    };
  }
  if (ref === 'relic:union-crushed-bulwark') {
    return {
      looks: [],
      inSet,
      first: 'Every 3rd Match gives +1 Shield, and every Shield adds +35 damage!',
      picks,
    };
  }
  if (ref === 'relic:union-avalanche-peak') {
    return {
      looks: [],
      inSet,
      first: 'Every 2nd Match grows +8 damage all climb and fires a free Blast!',
      picks,
    };
  }
  if (ref === 'relic:union-ironwood-grove') {
    return {
      looks: [SPOT_MARKS.again, CARD_MARKS.tree],
      inSet,
      first: 'Reuse a spot marked Again while leaving the tree to grow it faster!',
      picks: grows.length ? `You pick 3 cards using an Again spot and leave ${both(grows)}.` : picks,
    };
  }
  if (ref === 'relic:union-nova-cannon') {
    return {
      looks: [],
      inSet,
      first: 'With Prismatic Ray on your belt, any Laser fires a free Blast!',
      picks,
    };
  }
  if (ref === 'weapon:understudy') {
    return {
      looks: [],
      inSet,
      first: 'Blast Powder sits to its left — Understudy copies it!',
      picks,
    };
  }
  if (ref === 'weapon:understudy:A') {
    return {
      looks: [],
      inSet,
      first: 'Blast Powder and Flint Spark sit on both sides — it copies both!',
      picks,
    };
  }
  if (ref === 'weapon:understudy:B') {
    return {
      looks: [],
      inSet,
      first: 'Prismatic Ray sits to its left — it copies it twice with extra Crit!',
      picks,
    };
  }
  if (ref === 'relic:chain-bounty' || ref === 'relic:target-surge') {
    const markedPicked = pickedCards.filter(c => Boolean(c.marked || c.magnet)).length;
    return {
      looks: [CARD_MARKS.target],
      inSet,
      first: 'Match 2 or more Marked cards together!',
      picks: markedPicked >= 2 ? `${match} with ${markedPicked} Marks!` : picks,
    };
  }
  if (
    ref.startsWith('weapon:war-drum') || ref === 'relic:speed-sparks' || ref === 'relic:lightning-tail' ||
    ref === 'relic:tempo-engine' || ref === 'relic:union-sonic-boom'
  ) {
    const first = ref.startsWith('weapon:war-drum') && before.streak > 0
      ? `After ${before.streak} fast Matches in a row, you make another under ${FAST_S} seconds!`
      : `You make a fast Match under ${FAST_S} seconds!`;
    return { looks: [], inSet, first, picks };
  }
  if (ref === 'weapon:keen-dagger:A') {
    return { looks: [], inSet, first: 'With +70% Crit chance, most Matches land as lucky hits!', picks };
  }
  if (ref === 'weapon:paint-roller:B' && pickedCards.length === 3 && pickedCards.every(c => c.color === pickedCards[0].color)) {
    return {
      looks: [],
      inSet,
      first: 'Match 3 cards of the same color for ×1.85 damage and Holo paint!',
      picks: `You pick 3 ${COLOR_WORD[pickedCards[0].color]} cards: a Match!`,
    };
  }
  if (ref === 'weapon:snowball:A') {
    return { looks: [], inSet, first: 'On every 3rd Match, Avalanche Roll also blasts nearby cards!', picks };
  }
  if (
    ref.startsWith('weapon:rally-horn') || ref.startsWith('weapon:overvolt-coil') ||
    ref === 'relic:static-mint' || ref === 'relic:volt-purist' ||
    ref === 'relic:arc-conductor' || ref === 'relic:storm-capacitor' || ref === 'relic:thunderhead' ||
    ref === 'relic:union-arc-pinball' || ref === 'relic:union-storm-beam' || ref === 'relic:union-voltaic-tether'
  ) {
    return { looks: [], inSet, first: 'Look for 3 bolt cards to match together!', picks: 'You pick 3 bolt cards: a Match!' };
  }
  if (ref === 'relic:union-woven-grid') {
    return {
      looks: [LINK_LOOK],
      inSet,
      first: 'Match 3 touching cards for bonus damage and 2 new Links!',
      picks: 'You pick 3 touching cards: a Match!',
    };
  }
  if (ref === 'relic:union-streamer-pinata' && before.connections.length > 0) {
    const tiedCount = countReachableLinkEdges(before.connections, pickedSlotSet, linkMaxHops);
    if (tiedCount > 0) {
      return {
        looks: [LINK_LOOK],
        inSet,
        first: 'Match a Link to deal bonus damage and add 1 more Link!',
        picks: tiedCount === 1 ? `${match} popping a Link!` : `${match} popping ${tiedCount} Links!`,
      };
    }
  }
  if (ref === 'weapon:pinata:B') {
    return {
      looks: [CARD_MARKS.pinata],
      inSet,
      first: 'Two Piñatas hang on the board — match both to wipe the board!',
      picks: `${match} with both Piñatas!`,
    };
  }
  if ((ref === 'weapon:pinata' || ref === 'weapon:pinata:A') && pickedCards.some(c => (c.bounty ?? 0) > 0 && (c.stickyCharges ?? c.health ?? 2) === 1)) {
    return {
      looks: [CARD_MARKS.pinata],
      inSet,
      first: 'This cracked Piñata needs 1 more Match to burst!',
      picks: `${match} breaking the Piñata!`,
    };
  }
  if (ref === 'weapon:clone-mirror:B' || ref === 'relic:mirror-echo' || ref === 'relic:twin-mint') {
    return { looks: [], inSet, first: 'Look for 3 identical cards to match together!', picks: 'You pick 3 identical cards: a Match!' };
  }
  if (ref === 'relic:unique-purist' || ref.startsWith('weapon:prism-compass') || ref === 'relic:union-zenith-prism') {
    return { looks: [], inSet, first: 'Look for 3 cards with nothing the same!', picks: 'You pick 3 cards with nothing the same!' };
  }
  if (
    ref === 'relic:northern-lights' || ref === 'relic:rainbow-focus' || ref === 'relic:rainbow-mint' || ref === 'relic:chroma-supernova' ||
    (ref.startsWith('weapon:prismatic-ray') && new Set(pickedCards.map(c => c.color)).size === 3)
  ) {
    return { looks: [], inSet, first: 'Look for a Rainbow: 1 Orange, 1 Blue, and 1 Purple card!', picks: 'You pick a Rainbow Match!' };
  }

  const spot: SpotMarkId | null = view.usedSlots?.length ? 'used' : view.againSlots?.length ? 'again' : view.hotSlot != null ? 'hot' : view.showBestSpot ? 'best' : null;
  if (spot) return { looks: [SPOT_MARKS[spot]], inSet, first: `${noSetWord(SPOT_MARKS[spot].says)}.`, picks };
  const marks = inSet.length ? inSet : grows.length ? grows : left.slice(0, 2);
  if (marks.length) return { looks: marks.map(id => CARD_MARKS[id]), inSet, first: `This is ${both(marks)}.`, picks };
  if (before.boardSlotStamps?.includes('echo_well')) return { looks: [SPOT_STAMPS.echo_well], inSet, first: 'This spot counts your Match again.', picks };
  if (words.includes('links') && before.connections.length) {
    const tiedCount = countReachableLinkEdges(before.connections, pickedSlotSet, linkMaxHops);
    const first = before.connections.length === 1
      ? 'This line is a Link. It ties 2 cards.'
      : 'These lines are Links. Each ties 2 cards.';
    const linkPick = tiedCount === 1
      ? `${match} with a Link!`
      : tiedCount > 1
        ? `${match} popping ${tiedCount} Links!`
        : picks;
    return { looks: [LINK_LOOK], inSet, first, picks: linkPick };
  }
  if (words.includes('slot_power') && before.board.some((c, i) => isPicked(c) && Math.round(before.slotPower[i] ?? 0) > 0)) {
    return { looks: [POWER_LOOK], inSet, first: 'This spot has extra damage.', picks };
  }
  return { looks: [], inSet, first: 'Here is a board.', picks };
};

const noSetWord = (text: string): string => text
  .replace(/\bSets\b/g, 'Matches')
  .replace(/\bSet\b/g, 'Match')
  .replace(/\bsets\b/g, 'matches')
  .replace(/\bset\b/g, 'match');

/** What a beat says under the board: plain everyday English, zero engine shorthand, zero raw `→`, never "Set"/"Sets". */
export const sayBeat = (s: ChainStep): string => {
  if (/^Replay \d/.test(s.causeText) || /^Hare Salvo /.test(s.sourceName)) {
    return `The Match counts again: +${plain(s.damageDelta)} damage!`;
  }
  if (s.kind === 'echo' && /Echo (?:Set|Match)/.test(s.sourceName)) {
    return s.isCrit
      ? `A free extra Match (lucky hit): +${plain(s.damageDelta)} damage!`
      : `A free extra Match: +${plain(s.damageDelta)} damage!`;
  }
  if (s.sourceRef === 'board' && /Hidden Treasure Chest/.test(s.causeText)) {
    return 'Treasure Chest unlocked! Open it after the fight.';
  }
  if (s.sourceRef === 'board' && s.kind === 'match') {
    return s.coinsDelta >= 3
      ? `Your Match: ${plain(s.damageDelta)} damage · +${plain(s.coinsDelta)} coins`
      : `Your Match: ${plain(s.damageDelta)} damage`;
  }
  if (s.sourceRef === 'relic:midas-debt') return 'Midas price: −20% damage for +80% coins!';
  if (s.sourceRef === 'fighter:Sly Fox' && /Fast (?:Set|Match)/i.test(s.causeText)) {
    return `Fast Match! Weapons fire ${HERO.foxWeaponRepeats} times and +${HERO.foxSeconds}s!`;
  }
  if (s.sourceRef === 'card:wild' && s.bad) return `Wild card price: half damage (${s.say ?? '−50%'})!`;
  if (s.sourceRef === 'weapon:echo-stone' && s.bad) return `Price: ${s.say ?? '−20%'} damage on your Match!`;
  if (/^CRIT ×/.test(s.causeText)) return `A lucky hit! ${s.causeText.slice(5).replace(/!+$/, '')} damage`;
  if (s.kind === 'boost') {
    const say = noSetWord(s.say ?? s.badge).replace(/\s*→\s*/g, ': ');
    if (/^CRIT/.test(say)) return `A lucky hit! ${say.slice(5)} damage`;
    if (s.sourceRef === 'relic:super-ball') return /^\+2 cards/.test(say) ? 'Bounces hit 2 more cards!' : `Bounce damage ${say}!`;
    if (s.sourceRef === 'relic:iron-bamboo') return 'Your first 2 weapons fire twice!';
    if (s.sourceRef === 'relic:copper-coil') return `Blast damage ${say}!`;
    if (
      s.sourceRef === 'relic:prism-shard' ||
      s.sourceRef === 'relic:optic-focus' ||
      s.sourceRef === 'relic:northern-lights' ||
      s.sourceRef === 'relic:pure-optics-rig'
    ) return `Laser damage ${say}!`;
    if (s.sourceRef === 'relic:bouncer-pin' || s.sourceRef === 'relic:kinetic-coil' || s.sourceRef === 'relic:ricochet-prism') return `Bounce damage ${say}!`;
    if (s.sourceRef === 'relic:inferno-core') return `Fire damage ${say}!`;
    if (s.sourceRef === 'relic:high-tide') return `Echo damage ${say}!`;
    if (s.sourceRef === 'weapon:echo-stone' && !s.bad) return `Echo bonus: ${say} damage!`;
    if (s.sourceRef === 'weapon:paint-roller') return `Same color: ${say} damage!`;
    if (s.sourceRef === 'card:gold') return 'Gold card: double coins!';
    if (s.sourceRef === 'card:glass') return `Glass card: ${say} damage!`;
    if (s.sourceRef === 'card:steel') return `Steel card: ${say} damage!`;
    if (s.sourceRef === 'card:spots') return `Spot damage: ${say}!`;
    if (s.sourceRef === 'card:different') return `Nothing the same: ${say}!`;
    if (s.sourceRef === 'card:same') return `3 identical cards: ${say}!`;
    if (s.sourceRef === 'card:count') return `${say}!`;
    if (s.sourceRef === 'card:pays') return `${say}!`;
    if (s.sourceRef === 'relic:prism-veil') return `${say} every Match!`;
    if (s.sourceRef === 'fighter:Panda') return `Panda power: ${say} damage!`;
    if (s.sourceRef === 'fighter:Corgi') return `Golden Ball: ${say} damage!`;
    if (s.sourceRef === 'fighter:Sleepy Sloth') return `Waited 4 seconds: ${say} damage!`;
    if (s.sourceRef === 'fighter:Plump Pig') return `Saved coins: ${say} damage!`;
    if (s.sourceRef === 'fighter:Bandit Raccoon') return `Weapons on belt: ${say} damage!`;
    if (s.sourceRef === 'fighter:Orange Tabby') return `Orange Tabby power: ${say} damage!`;
    if (s.sourceRef === 'fighter:March Hare') return `Every 3rd Match: ${say} damage!`;
    if (s.sourceRef === 'fighter:Crafty Platypus') return `Gadget Triple: ${say} damage!`;
    return /^[+×][\d.,]+$/.test(say) ? `${say} damage!` : say;
  }
  const turnedOff = /^(?:Turned off|Eased) (\w+) for (\d+) (?:Sets|Matches)/i.exec(s.causeText);
  if (turnedOff) {
    const traitName = EASED[turnedOff[1].toLowerCase()] ?? turnedOff[1];
    return `${traitName} stops counting for ${turnedOff[2]} Matches (full damage kept)!`;
  }

  if (/^Gilded Jackpot!/.test(s.causeText)) {
    const coins = s.coinsDelta > 0 ? ` & +${plain(s.coinsDelta)} coins` : '';
    return `Piñata burst! Nearby cards turn Holo: +${plain(s.damageDelta)} damage${coins}!`;
  }

  let cleaned = noSetWord(s.causeText);
  if (s.sourceRef === 'weapon:understudy' && /^[^:!→]{2,28}: /.test(cleaned)) {
    cleaned = `Copied ${cleaned}`;
  } else if (s.sourceName) {
    const escaped = s.sourceName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    cleaned = cleaned.replace(new RegExp(`^${escaped}\\s*(?:→|:)\\s*`), '');
  }
  cleaned = cleaned
    .replace(/^(?:Snowball|Avalanche Roll|Glacier Crush)\s*\(\d+\)\s*(?:→|:)\s*/, 'Grown hit: ')
    .replace(/^(?:Medic Pouch|Link Mender|Heart Siphon|Tidal Echo|Dragon Forge)\s*(?:→|:)\s*/, '')
    .replace(/^Harvest Scythe!\s*/, '')
    .replace(/^Count Cadence complete!\s*/, '1s, 2s, 3s complete! ')
    .replace(/^Chameleon Crown complete!\s*/, '4 Rainbows in a row! ')
    .replace(/^Five-Star Genius complete!\s*/, '3 all-different Matches in a row! ')
    .replace(/^(?:Ascending Ladder|Color Waltz|Shape Carousel) complete!\s*/, 'Pattern complete! ')
    .replace(/^Time Crystal\s*(?:→|:)\s*/, 'Clock card: ')
    .replace(/^BINGO #\d+! Blasted line for /, 'Bingo! Cleared a whole line for ')
    .replace(/^Mirrored 1 opposite card at 200% damage!$/, 'Popped the opposite card for double damage!')
    .replace(/^World Shift\s*(?:→|:)\s*/, 'Painted the board: ')
    .replace(/^Rested 4s\s*(?:→|:)\s*guaranteed /, 'Waited 4s: sure ')
    .replace(/^Defused Guillotine Crown\s*(?:→|:)\s*/, 'Defused the Trap: ')
    .replace(/\s*\(slot \d+\)/g, '')
    .replace(/Money Cannon damage!/, 'damage!')
    .replace(/Iron Press damage!/, 'damage!')
    .replace(/^Strongest spot counted 2× \(\+(\d+)\)!/, 'Strongest spot counted 2×: +$1 damage!')
    .replace(/(\+\d+%)\s+all climb/g, '$1 damage all climb')
    .replace(/REPLAY ×(\d+)!+/g, (_, n: string) => `The Match plays ${n} times!`)
    .replace(/CLIMB!/g, 'damage all climb!')
    .replace(/HINT/g, 'Hint')
    .replace(/(\+\d+%\s*)Crit(?:\s+chance)?\b/g, '$1__CRIT_CHANCE__')
    .replace(/\bCrit\s+chance\b/g, '__CRIT_CHANCE__')
    .replace(/\bCrit\b/g, 'lucky hit')
    .replace(/__CRIT_CHANCE__/g, 'Crit chance')
    .replace(/\s*→\s*/g, ': ')
    .replace(/(\+)(\d{4,})(?=\s+(?:damage|coins))/gi, (_, sign: string, num: string) => `${sign}${Number(num).toLocaleString('en-US')}`)
    .replace(/\bCoins\b/g, 'coins')
    .replace(/\bHearts?\b/g, m => m.toLowerCase())
    .replace(/\b1 (card|Link|Mark|Twin|Shield|bolt|Match)s\b/g, '1 $1')
    .replace(/\b([2-9]|\d{2,}) free (Blast|Laser|Bounce)\b/g, '$1 free $2s')
    .replace(/!!+/g, '!');
  const words = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  const rawDealtStr = String(Math.round(s.damageDelta));
  const dealtStr = plain(s.damageDelta);
  const hasDealtDmg = s.damageDelta > 0 && (words.includes(dealtStr) || words.replace(/,/g, '').includes(rawDealtStr)) && /damage/i.test(words);
  const critTag = s.isCrit && !/lucky hit/i.test(words) ? ' (lucky hit)' : '';
  if (s.damageDelta > 0 && !hasDealtDmg) {
    const coins = s.coinsDelta > 0 && !/coin/i.test(words) ? ` & +${plain(s.coinsDelta)} coins` : '';
    const sep = words.includes(':') ? ' for ' : ': ';
    return `${words.replace(/[!.]+$/, '')}${sep}+${dealtStr} damage${coins}${critTag}!`.replace(/!!+/g, '!');
  }
  if (s.coinsDelta > 0 && !/coin/i.test(words)) {
    return `${words.replace(/[!.]+$/, '')} & +${plain(s.coinsDelta)} coins${critTag}!`.replace(/!!+/g, '!');
  }
  return critTag ? `${words.replace(/[!.]+$/, '')}${critTag}!`.replace(/!!+/g, '!') : words;
};

/** Items that actually create Link lines on the board (so helper `link-stone` never hijacks payoff relics' `sayAfter`). */
const LINK_CREATOR_REFS = (ref: SceneRef): boolean =>
  ref.startsWith('weapon:link-stone') ||
  ref === 'relic:shrapnel-loom' ||
  ref === 'craft:craft-links-2' ||
  ref === 'relic:union-streamer-pinata' ||
  ref === 'relic:union-woven-grid' ||
  ref === 'relic:union-voltaic-tether' ||
  ref === 'relic:union-pinball-tether';

/** Items whose Fire burns visibly strengthen board spots (`slotPower`). */
const FIRE_SPOT_REFS = (ref: SceneRef): boolean =>
  ref === 'craft:craft-oil-3' ||
  ref.startsWith('weapon:flint-spark') ||
  ref === 'weapon:blast-powder:A' ||
  ref === 'weapon:oil-canister' ||
  ref === 'weapon:oil-canister:B' ||
  ref === 'relic:eternal-flame' ||
  ref === 'relic:gilded-ember' ||
  ref === 'relic:speed-sparks' ||
  ref === 'relic:union-scorched-alley';

/**
 * Narrates the real board/state transformation visible on `scene.after` compared to `scene.before`.
 * Falls back to `'New cards come in.'` only when fresh replacement cards are the sole visible change.
 */
export const sayAfter = (scene: Pick<ItemScene, 'ref' | 'before' | 'after' | 'run' | 'afterRun' | 'pick' | 'beats'>): string => {
  const { ref, before, after, run, afterRun, pick, beats } = scene;
  const pickSlots = pick.map(p => before.board.findIndex(b => b.id === p.id)).filter(i => i >= 0);
  const beforeById = new Map(before.board.map(c => [c.id, c]));

  // 1. Specific high-clarity item & hero outcomes verified from real before -> after diff
  if (ref === 'relic:tardigrade-shell' && after.shields < before.shields && afterRun.hearts === run.hearts) {
    return 'Your Shield blocked the Spike Trap — no heart lost!';
  }
  if (ref === 'relic:phoenix-feather') {
    return 'You survived with 1 heart, and a fresh board dealt in!';
  }
  if (ref === 'relic:nine-lives') {
    return 'You survived with 1 heart, and now deal double damage!';
  }
  if (ref === 'dare:hourglass_hoard' && after.timeLeftMs < before.timeLeftMs) {
    return 'Treasure Chest won! Watch the clock: −15 seconds.';
  }
  if (ref === 'dare:bombed_chest' && afterRun.hearts < run.hearts) {
    return 'Treasure Chest won before the fuse ran out (−1 heart)!';
  }
  if (ref === 'dare:guillotine_crown') {
    return 'Trap defused! You deal +30% damage all climb!';
  }
  if (ref === 'dare:clockwork_snare') {
    return 'Trap defused! 3 cards in your deck now have Replay!';
  }
  if (ref === 'dare:glass_vow') {
    return 'Extra coins earned — keep dodging hits at 2 hearts!';
  }
  if (ref === 'dare:tight_box_vow') {
    return 'Beat this 6-card floor to win +25% damage all climb!';
  }
  if (before.hiddenChestSlot != null && after.hiddenChestSlot == null) {
    return ref === 'relic:treasure-map'
      ? 'Treasure Chest unlocked — open it after the fight for +20 extra coins!'
      : 'Treasure Chest unlocked! You open it after the fight.';
  }
  if (ref === 'weapon:field-stone') {
    return `All ${after.board.length} spots fill back in — more choices to spot!`;
  }
  if (ref === 'weapon:field-stone:B') {
    return 'Clearing Sticky cards builds lasting climb damage!';
  }
  if (ref === 'weapon:neat-freak' || ref === 'weapon:neat-freak:B') {
    return 'New cards deal in and sort themselves by color and shape!';
  }
  if (ref === 'weapon:war-drum:B') {
    return 'Fast Matches build extra Crit chance for the whole floor!';
  }
  if (ref === 'weapon:wild-card:B') {
    if (after.timeLeftMs > before.timeLeftMs) {
      const sec = Math.round((after.timeLeftMs - before.timeLeftMs) / 1000);
      return `+${sec}s added, and your next non-Wild Match hits ×2!`;
    }
    return 'Your next non-Wild Match is primed for ×2 damage!';
  }
  if (ref === 'craft:craft-wild-2') {
    return 'The Wild shape stood in to finish the Match, and new cards deal in!';
  }
  if (ref === 'craft:craft-repaint-8') {
    const oranges = after.board.filter(c => c.color === 'red').length;
    return `${oranges} Orange cards sit on the board, making Orange Matches easy to spot!`;
  }
  if (ref === 'craft:craft-bolt-8') {
    const bolts = after.board.filter(c => c.shape === 'squiggle').length;
    return bolts === 1
      ? '1 bolt card sits on the board for your next Match!'
      : `${bolts} bolt cards sit on the board, making 3-bolt Matches easy to spot!`;
  }
  if (ref === 'craft:craft-steel-2') {
    const steels = after.board.filter(c => c.material === 'steel').length;
    return steels === 1
      ? 'The Steel card stays on the board, boosting your next Match too!'
      : `${steels} Steel cards stay on the board, boosting your next Match too!`;
  }
  if (ref === 'weapon:trash-compactor:A') {
    return 'The whole board wiped clean and fresh cards dealt in!';
  }
  if (ref === 'relic:link-mender' && afterRun.hearts > run.hearts) {
    const healed = afterRun.hearts - run.hearts;
    return `Popping Links healed +${healed} heart${healed === 1 ? '' : 's'}!`;
  }
  if (ref === 'relic:medic-pouch' && afterRun.hearts > run.hearts) {
    const healed = afterRun.hearts - run.hearts;
    return `Every 5th Match healed +${healed} heart${healed === 1 ? '' : 's'}!`;
  }
  if (ref === 'relic:heart-siphon' && afterRun.hearts > run.hearts) {
    const healed = afterRun.hearts - run.hearts;
    return `Every 3rd lucky hit healed +${healed} heart${healed === 1 ? '' : 's'}!`;
  }
  if (ref === 'relic:speed-sparks') {
    const burned = slotsBoosted(before, after).length;
    return burned > 0
      ? `+10% Fire chance this floor, and ${burned} burned spot${burned === 1 ? '' : 's'} grew stronger!`
      : 'Fast Matches add +10% Fire chance for this whole floor!';
  }
  if (ref === 'relic:golden-bone') {
    return 'A card in your deck permanently turned Holo and Gold!';
  }
  if (ref === 'relic:union-mural-master') {
    return 'The whole row was painted your color with extra spot damage!';
  }
  if (ref === 'relic:union-avalanche-peak') {
    return 'You gained +8 damage all climb, and the free Blast cleared nearby cards!';
  }

  // Hero-specific `sayAfter`
  if (ref === 'hero:Cairn Turtle') {
    const pwr = Math.round(after.slotPower[4] ?? 0);
    return `The middle spot grew stronger (+${pwr} damage all climb)!`;
  }
  if (ref === 'hero:Axolotl' && afterRun.hearts > run.hearts) {
    const healed = afterRun.hearts - run.hearts;
    return healed === 1
      ? 'The free Echo healed +1 heart!'
      : `The free Echoes healed +${healed} hearts!`;
  }
  if (ref === 'hero:Corgi') {
    return 'That card turned Holo and Gold, and the Golden Ball bounced!';
  }
  if (ref === 'hero:Ember Tiger') {
    return 'Burned cards came back Orange for your next orange Match!';
  }
  if (ref === 'hero:Chill Capybara') {
    return 'Fresh bolt cards dealt in, and 1 deck card turned into a bolt!';
  }
  if (ref === 'hero:Monkey' || ref === 'relic:top-banana') {
    const popped = beats
      .filter(b => (b.sourceRef === 'fighter:Monkey' || b.sourceRef === 'relic:top-banana') && b.damageDelta > 0)
      .reduce((n, b) => n + b.affectedSlots.length, 0);
    return popped === 1
      ? 'The opposite card popped across the purple mirror line!'
      : 'Opposite cards popped across the purple mirror line!';
  }
  if (ref === 'hero:Orange Tabby') {
    const poppedLinks = Math.max(0, before.connections.length - after.connections.length);
    if (poppedLinks > 0) {
      return poppedLinks === 1
        ? '1 starting Link snapped for bonus damage!'
        : `${poppedLinks} starting Links snapped for bonus damage!`;
    }
  }

  // Clock gain preserved (`craft-time-3`, `relic:union-sonic-boom`, `hero:Sly Fox`, `tempo-engine`, `power-nap`, `lightning-tail`, `wild-card*`)
  if (KEEP_CLOCK_REFS.has(ref) && after.timeLeftMs > before.timeLeftMs) {
    const sec = Math.round((after.timeLeftMs - before.timeLeftMs) / 1000);
    return `+${sec} extra second${sec === 1 ? '' : 's'} added to the clock!`;
  }

  // 2. Trait Sculptor: new cards came in matching the shared trait!
  if (ref === 'relic:trait-sculptor') {
    const newCards = pickSlots.map(i => after.board[i]).filter(Boolean);
    if (pick.every(c => c.color === pick[0].color) && newCards.every(c => c.color === pick[0].color)) {
      return `The 3 new cards came in ${COLOR_WORD[pick[0].color]} too!`;
    }
    if (pick.every(c => c.shape === pick[0].shape) && newCards.every(c => c.shape === pick[0].shape)) {
      return `The 3 new cards came in as ${SHAPE_PLURAL[pick[0].shape]} too!`;
    }
  }

  // 3. Clarity Lens eased a trait
  if (after.simplifiedTrait && after.simplifiedTrait !== before.simplifiedTrait) {
    return `All cards now look the same in ${EASED[after.simplifiedTrait] ?? 'one trait'} for 2 Matches!`;
  }

  // 4. Whole board painted one color (World Brush / Fiesta Mural)
  const afterColors = new Set(after.board.map(c => c.color));
  const beforeColors = new Set(before.board.map(c => c.color));
  const holoDiff = countHolo(after) - countHolo(before);
  const goldDiff = countGold(after) - countGold(before);
  if (afterColors.size === 1 && beforeColors.size > 1) {
    const col = COLOR_WORD[[...afterColors][0]];
    if (holoDiff >= 2) return `The whole board is ${col}, with ${holoDiff} new Holo cards!`;
    if (goldDiff >= 2) return `The whole board is ${col}, with ${goldDiff} new Gold cards!`;
    return `The whole board is now ${col}!`;
  }

  // 5. Growing card grew OR replanted (zero raw `→`!)
  for (const ac of after.board) {
    const bc = beforeById.get(ac.id);
    if (!bc) continue;
    if (ac.orchardKind === 'bonsai' && bc.orchardKind === 'bonsai' && (ac.orchardStacks ?? 0) > (bc.orchardStacks ?? 0)) {
      const goal = boardViewOf(run, after).treeSets ?? 3;
      const bSt = Math.min(goal, bc.orchardStacks ?? 0);
      const aSt = Math.min(goal, ac.orchardStacks ?? 0);
      return aSt - bSt >= 2
        ? `The tree grew twice as fast (${bSt}/${goal} to ${aSt}/${goal})!`
        : `The tree grew (${bSt}/${goal} to ${aSt}/${goal}).`;
    }
    if (ac.orchardKind === 'greedy_chest' && bc.orchardKind === 'greedy_chest' && (ac.chest ?? 0) > (bc.chest ?? 0)) {
      return `The Chest grew bigger (+${plain(bc.chest ?? 0)} to +${plain(ac.chest ?? 0)})!`;
    }
    if (ac.orchardKind === 'piggy_nest' && bc.orchardKind === 'piggy_nest' && (ac.orchardStacks ?? 0) > (bc.orchardStacks ?? 0)) {
      const bRate = 5 + (bc.orchardStacks ?? 0) * 3;
      const aRate = 5 + (ac.orchardStacks ?? 0) * 3;
      return `The Nest grew (+${bRate} to +${aRate} coins next Match)!`;
    }
  }
  if (ref === 'relic:prism-chrysalis') {
    const grewChrys = after.board.filter(ac => {
      const bc = beforeById.get(ac.id);
      return Boolean(bc && ac.orchardKind === 'chrysalis' && bc.orchardKind === 'chrysalis' && (ac.orchardStacks ?? 0) > (bc.orchardStacks ?? 0));
    });
    if (grewChrys.length === 1) {
      const bc = beforeById.get(grewChrys[0].id)!;
      return `Your Chrysalis grew (${bc.orchardStacks ?? 0}/3 to ${grewChrys[0].orchardStacks ?? 0}/3)!`;
    }
    if (grewChrys.length > 1) {
      return `${grewChrys.length} Chrysalises grew closer to hatching!`;
    }
  }
  const newChests = after.board.filter(c => c.orchardKind === 'greedy_chest' && beforeById.get(c.id)?.orchardKind !== 'greedy_chest').length;
  if (newChests > 0) return newChests === 1 ? 'A new Chest appeared on the board right away!' : `${newChests} new Chests appeared on the board!`;
  const newTrees = after.board.filter(c => c.orchardKind === 'bonsai' && beforeById.get(c.id)?.orchardKind !== 'bonsai').length;
  if (newTrees > 0) return 'A new tree sprouted on the board right away!';
  const newEggs = after.board.filter(c => (c.orchardKind === 'golden_egg' || c.goldenEgg) && !(beforeById.get(c.id)?.orchardKind === 'golden_egg' || beforeById.get(c.id)?.goldenEgg)).length;
  if (newEggs > 0) return 'A new golden Egg was laid on the board!';

  // 6. Sticky card stayed on the board after being picked (craft-sticky-7, double-dip-sap)
  const stayedStickyCards = pick
    .map(p => after.board.find(a => a.id === p.id && ((a.stickyCharges ?? a.health ?? 0) >= 1)))
    .filter((a): a is LabCard => Boolean(a));
  if (stayedStickyCards.length > 0 && (ref === 'craft:craft-sticky-7' || ref === 'relic:double-dip-sap')) {
    const left = Math.max(1, stayedStickyCards[0].stickyCharges ?? stayedStickyCards[0].health ?? 1);
    return `The Sticky card stayed on the board for ${left} more ${left === 1 ? 'Match' : 'Matches'}!`;
  }

  // 6b. Piñata cracked vs respawned
  if (ref === 'weapon:pinata:B') {
    return 'The board wiped clean, and 2 new Piñatas hung up!';
  }
  if (ref === 'weapon:pinata:A') {
    const hasNewPinata = after.board.some(c => (c.bounty ?? 0) > 0);
    if (holoDiff > 0 && hasNewPinata) {
      return `${holoDiff} nearby card${holoDiff === 1 ? '' : 's'} turned Holo, and a new Piñata hung up!`;
    }
    if (hasNewPinata) return 'A new Piñata hung on the board!';
  }
  if (ref === 'weapon:pinata') {
    const stayedPinata = pick.some(p => after.board.some(a => a.id === p.id && (a.bounty ?? 0) > 0));
    if (stayedPinata) return 'The Piñata cracked — match it once more to pop it!';
    if (after.board.some(c => (c.bounty ?? 0) > 0)) return 'A new Piñata hung on the board!';
  }

  // 7. New Links tied on the board (STRICTLY gated to Link-creating items; diff by endpoint card IDs so Neat-Freak shifts never miscount!)
  if (LINK_CREATOR_REFS(ref)) {
    if (ref === 'relic:union-pinball-tether') {
      const woveBeat = beats.find(b => b.sourceRef === ref && /Wove (\d+) new Links?/i.test(b.causeText));
      const woveCount = woveBeat ? Number(/Wove (\d+) new Links?/i.exec(woveBeat.causeText)?.[1] ?? 0) : 0;
      if (woveCount > 0) {
        return woveCount === 1 ? 'A new Link line ties 2 cards on the board.' : `${woveCount} new Link lines tie cards on the board!`;
      }
    }
    const linkCardKey = (board: readonly LabCard[], l: { positionA: number; positionB: number }): string => {
      const a = board[l.positionA]?.id ?? `slot:${l.positionA}`;
      const b = board[l.positionB]?.id ?? `slot:${l.positionB}`;
      return a < b ? `${a}|${b}` : `${b}|${a}`;
    };
    const beforeLinkKeys = new Set(before.connections.map(l => linkCardKey(before.board, l)));
    const newLinks = after.connections.filter(l => !beforeLinkKeys.has(linkCardKey(after.board, l)));
    if (newLinks.length > 0) {
      return newLinks.length === 1 ? 'A new Link line ties 2 cards on the board.' : `${newLinks.length} new Link lines tie cards on the board!`;
    }
  }

  // 8. Spot damage increased on the board (including Fire spotPower!)
  const boosted = slotsBoosted(before, after);
  if (boosted.length > 0 && (
    ref.includes('mirror-shard') || ref.includes('hot-spot') || ref.includes('sniper-lens') ||
    ref === 'weapon:field-stone:A' || ref === 'weapon:neat-freak:A' || ref === 'weapon:bowling-ball:A' ||
    ref === 'weapon:proximity-mine:B' || ref === 'weapon:war-drum:A' ||
    ref === 'relic:union-accordion-grid' || ref === 'relic:union-deadeye-scope' ||
    ref === 'relic:union-bulwark-anvil' || ref === 'relic:union-ironwood-grove' ||
    ref === 'relic:union-dragon-forge'
  )) {
    if (boosted.length === 1) {
      const pwr = Math.round(after.slotPower[boosted[0]] ?? 0);
      return `That spot now has +${pwr} damage all climb!`;
    }
    return `${boosted.length} spots gained extra damage all climb!`;
  }
  if (boosted.length > 0 && FIRE_SPOT_REFS(ref)) {
    return boosted.length === 1
      ? 'That burned spot gained extra damage all climb!'
      : `${boosted.length} burned spots gained extra damage all climb!`;
  }

  // 9. Bingo dots stamped / line cleared
  if (ref === 'relic:bingo-card') {
    return 'The whole line cleared, and new cards deal in!';
  }

  // 10. Clones / Copies / Twins
  if (ref.startsWith('weapon:clone-mirror')) {
    const added = Math.max(0, (afterRun.deck?.length ?? 0) - (run.deck?.length ?? 0));
    if (added > 0) {
      if (ref === 'weapon:clone-mirror:A') {
        return `${added} Holo copies with +${WEAPON_UPGRADES['clone-mirror'].evoACopyDmg[0]} damage joined your deck for good!`;
      }
      const third = pick[2] as LabCard | undefined;
      return third?.holo
        ? `${added} permanent Holo copies of your 3rd card joined your deck!`
        : `${added} permanent copies of your 3rd card joined your deck!`;
    }
  }
  if (ref === 'relic:union-twin-kaleidoscope') {
    return holoDiff > 0 ? 'New Holo copies sit on the board ready to match!' : 'Matching copies sit on the board ready to match!';
  }
  if (ref === 'craft:craft-mirror-3') {
    return 'That card copied itself over another card for good!';
  }
  if (ref.startsWith('weapon:twin-seed')) {
    const newPairedTwins = after.board.filter(c =>
      Boolean(c.twinOf) &&
      !beforeById.has(c.id) &&
      hasBoardTwinPartner(after.board, c, after.activeAttributes)
    ).length;
    if (newPairedTwins === 1) return 'A new Twin card paired up on the board!';
    if (newPairedTwins > 1) return `${newPairedTwins} new Twin cards paired up on the board!`;
  }

  // 11. Marks spread / re-placed
  if (ref === 'relic:mark-spread') {
    return '2 extra target Marks spread onto the board!';
  }
  const newMarks = after.board.filter(c => (c.marked || c.magnet) && !beforeById.get(c.id)?.marked && !beforeById.get(c.id)?.magnet).length;
  if (newMarks > 0 && (ref.startsWith('weapon:magnet') || ref.startsWith('weapon:crossbow-sight') || ref === 'relic:union-bounty-corral')) {
    return newMarks === 1 ? 'A new target Mark appeared on the board!' : `${newMarks} new target Marks appeared on the board!`;
  }

  // 12. Cards turned Sticky (always exclude Piñatas!)
  const newSticky = after.board.filter(c =>
    !(c.bounty ?? 0) && (c.stickyCharges ?? 0) > 1 && !((beforeById.get(c.id)?.stickyCharges ?? 0) > 1)
  ).length;
  if (newSticky > 0 && (ref === 'relic:tar-detonator' || ref === 'relic:union-confetti-keg')) {
    return newSticky === 1 ? 'A card turned Sticky and lasts 2 Matches!' : `${newSticky} cards turned Sticky and last 2 Matches!`;
  }

  // 13. Falling tiles / Card Lasso A card power & coins
  if (ref.startsWith('weapon:falling-tiles')) {
    const fellCoins = after.board.some(c => (c.bonusMoney ?? 0) > 0 && !beforeById.get(c.id)?.bonusMoney);
    return fellCoins
      ? `Cards fell down with extra damage and +${WEAPON_UPGRADES['falling-tiles'].evoACoins[0]} coins!`
      : 'Cards fell down and gained extra damage!';
  }
  if (ref === 'weapon:card-lasso:A') {
    const caughtBoosted = after.board.filter(c => (c.bonusPoints ?? 0) >= (beforeById.get(c.id)?.bonusPoints ?? 0) + 16).length;
    if (caughtBoosted === 1) return '1 caught card gained +16 damage until you match it!';
    if (caughtBoosted > 1) return `${caughtBoosted} caught cards gained +16 damage until you match them!`;
  }

  // 14. Paint Roller / Oil Canister A
  if (ref.startsWith('weapon:paint-roller')) {
    return holoDiff > 0 ? 'Nearby cards were painted and turned Holo!' : 'Nearby cards were painted with extra damage!';
  }
  if (ref === 'weapon:oil-canister:A') {
    return 'Burned cards came back Orange!';
  }

  // 15. Cards turned Holo or Gold
  if (holoDiff > 0 && goldDiff > 0) {
    const newBoth = after.board.filter(c => c.holo && c.material === 'gold' && !(beforeById.get(c.id)?.holo && beforeById.get(c.id)?.material === 'gold')).length;
    return newBoth === 1 ? '1 card on the board turned Holo and Gold!' : 'Cards on the board turned Holo and Gold!';
  }
  if (holoDiff > 0) {
    return holoDiff === 1 ? '1 card on the board turned Holo!' : `${holoDiff} cards on the board turned Holo!`;
  }
  if (goldDiff > 0) {
    return goldDiff === 1 ? '1 card on the board turned Gold!' : `${goldDiff} cards on the board turned Gold!`;
  }

  // 16. Bolts refilled
  if (
    (ref.startsWith('weapon:rally-horn') || ref.startsWith('weapon:overvolt-coil') || ref === 'relic:arc-conductor' ||
      ref === 'relic:union-arc-pinball' || ref === 'relic:union-storm-beam' || ref === 'relic:union-storm-magnet') &&
    after.board.filter(c => c.shape === 'squiggle').length >= 3
  ) {
    return 'Fresh bolt cards came in for another 3-bolt Match!';
  }

  // 17. Shields gained
  if (after.shields > before.shields) {
    return `You gained +1 Shield (${after.shields} held now)!`;
  }

  // 18. Glass broke / Steel smelted
  if (beats.some(b => /Glass card broke/.test(b.causeText))) {
    return 'The broken Glass card left your deck, and new cards deal in.';
  }
  if (ref === 'relic:smelt-hammer') {
    return 'The Steel card was smelted and removed from your deck!';
  }

  // 19. Fresh Oil / Mine placed
  if (ref === 'relic:union-solar-refinery' && after.board.some(c => c.stamps?.includes('oil'))) {
    return 'Fresh Oil coats a card on the board!';
  }
  if ((ref === 'relic:union-chain-crater' || ref === 'weapon:proximity-mine' || ref === 'weapon:proximity-mine:A') && after.board.some(c => c.stamps?.includes('powder'))) {
    const newMines = after.board.filter(c => c.stamps?.includes('powder') && !beforeById.get(c.id)?.stamps?.includes('powder')).length;
    return newMines > 1 ? `${newMines} new Mines were planted on the board!` : 'A new Mine was planted on the board!';
  }

  // 19b. Fresh Mirror Splitter cards placed on board
  if (ref === 'weapon:mirror-splitter' || ref === 'weapon:mirror-splitter:A') {
    const newMirrors = after.board.filter(c => Boolean(c.isMirrorSplitter) && !beforeById.get(c.id)?.isMirrorSplitter).length;
    const totalMirrors = after.board.filter(c => Boolean(c.isMirrorSplitter)).length;
    if (newMirrors === 1) return 'A fresh Mirror appeared on the board!';
    if (newMirrors > 1) return `${newMirrors} fresh Mirrors appeared on the board!`;
    if (totalMirrors > 0) return `${totalMirrors} Mirrors are ready on the board!`;
  }

  // 20. Jackpot Crown spawned +4 coin card(s)
  if (ref === 'relic:jackpot-crown') {
    const newCoinCards = after.board.filter(c => (c.bonusMoney ?? 0) > 0 && !beforeById.get(c.id)?.bonusMoney).length;
    if (newCoinCards === 1) return 'A +4 coin card dealt onto the board!';
    if (newCoinCards > 1) return `${newCoinCards} +4 coin cards dealt onto the board!`;
  }

  return 'New cards come in.';
};
