/**
 * Cutesy, high-variety rationale generator for the Shop Auto Buy Ledger (`src/lab/autoBuyNotes.ts`).
 *
 * Pure, deterministic, zero-RN copy module:
 *  - Every rationale is short, warm, playful, and grounded in the *actual* build synergy,
 *    union pairing, discount order, heal safety, or dodged trap that drove Auto Buy's pick.
 *  - Tracks used template keys per Shop visit so consecutive beats never repeat themselves.
 *  - Respects TrioEvo's plain-English clarity guardrails (zero banned jargon; concise for 320px iPhones).
 */
import {
  autoBuyCoinReserve,
  getAutoBuyBuildIdentity,
  type AutoBuyAction,
  type AutoBuyBuildIdentity,
  type AutoBuyReasonKind,
  type AutoBuyReasonMeta,
} from './autoBuy';
import { LAB_SHOP_SIZE, labRollHearts } from './engine';
import type { LabAttrId, LabRunState } from './types';

interface NoteContext {
  build: AutoBuyBuildIdentity;
  lane: string;
  sameLane: boolean;
  fromLane: string;
  toLane: string;
  itemName: string;
  nextLv: number;
  dodged: string;
  floor: number;
  fighter: string;
  rollCost: number;
  rollHearts: number;
}

type NoteTemplate = (c: NoteContext) => string;

const LANE_WORD: Readonly<Record<LabAttrId, string>> = {
  laser: 'Laser',
  fire: 'Fire',
  blast: 'Blast',
  rainbow: 'Rainbow',
  ricochet: 'Bounce',
  echo: 'Echo',
  bolts: 'Bolts',
  links: 'Links',
  marks: 'Marks',
  crit: 'Crit',
  slot_power: 'Spot-Power',
  holo: 'Holo',
  clones: 'Clone',
  shields: 'Shield',
  streak: 'Speed',
  coins: 'Coin',
  luck: 'Luck',
  vitality: 'Heart',
  prism: 'All-Different',
  board: 'Board',
};

const hashString = (s: string): number => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
};

const pickUnused = (
  bucket: string,
  templates: readonly NoteTemplate[],
  ctx: NoteContext,
  seedKey: string,
  usedKeys?: Set<string>
): string => {
  const n = templates.length;
  const start = hashString(seedKey) % n;
  for (let offset = 0; offset < n; offset++) {
    const idx = (start + offset) % n;
    const key = `${bucket}:${idx}`;
    if (!usedKeys || !usedKeys.has(key)) {
      usedKeys?.add(key);
      return templates[idx](ctx);
    }
  }
  return templates[start](ctx);
};

// ─── 140+ Cutesy Rationale Templates Across Every Decision Kind ──────────────

const CRAFT_SPECIAL_TEMPLATES: Readonly<Record<string, readonly NoteTemplate[]>> = {
  'craft-retrigger': [
    () => 'Stamping Replay on 3 cards so Matches score twice!',
    () => 'Giving 3 deck cards a Replay stamp for double Match scoring!',
    () => 'Adding Replay to 3 cards — extra Match scoring right in the deck!',
    () => 'Three fresh Replay cards so our Matches count an extra time!',
  ],
  'craft-echo-well': [
    () => 'Stamping a cozy Replay spot right in the middle!',
    () => 'Turning a safe center tile into a Replay spot!',
    () => 'Adding a Replay spot where Matches love to land!',
    () => 'Putting a Replay tile right in prime board turf!',
  ],
  'craft-tile-power': [
    c => `Piling extra punch onto our best ${c.build.name} spot!`,
    () => 'Hammering more power right onto our favorite center tile!',
    () => 'Beefing up our prime board spot for big hits!',
    () => 'Stacking permanent tile punch right in the sweet spot!',
  ],
  'craft-glass-6': [
    () => 'Polishing shiny Glass cards for huge pop-off hits!',
    () => 'Turning deck cards to Glass — handle with sparkle!',
    () => 'Adding sparkly Glass power to our deck!',
    () => 'Upgrading cards to Glass for crisp mega damage!',
  ],
  'craft-gold-4': [
    () => 'Gilding deck cards so every fight pays extra coins!',
    () => 'Sprinkling Gold cards into the deck for future shopping!',
    () => 'Making shiny Gold cards to fatten our coin pouch!',
    () => 'Early Gold cards = richer shops all climb!',
  ],
  'craft-gold-card': [
    () => 'Minting a +20 coin card for extra pocket change!',
    () => 'Adding a +20 coin card to keep coins flowing!',
    () => 'One +20 coin card now means more shopping later!',
  ],
  'craft-remove-5': [
    () => 'Trimming deck fluff so our best cards show up faster!',
    () => 'Spring-cleaning 5 weak cards out of the deck!',
    () => 'Slimmer deck means our favorite combos land sooner!',
    () => 'Decluttering the deck — Marie Kondo would be proud!',
  ],
  'craft-sticky-7': [
    () => 'Coating cards in Sticky goo to feed our Sticky combo!',
    () => 'Adding extra Sticky sweetness for bigger pops!',
    () => 'More Sticky cards so our build sticks the landing!',
  ],
  'craft-steel-2': [
    () => 'Forging sturdy Steel cards to power up our blasts!',
    () => 'Adding heavy Steel cards right into the mix!',
    () => 'Clang! Tough Steel cards to fuel our combo!',
  ],
  'craft-bolt-8': [
    c => `Adding Bolt cards so our ${c.build.tag} zaps nonstop!`,
    () => 'Packing the deck with extra Bolts for electric hits!',
    () => 'More Bolt shapes = way more lightning triggers!',
  ],
  'craft-mark-6': [
    c => `Marking extra cards to feed our ${c.build.tag}!`,
    () => 'Stamping bright target Marks right onto our deck!',
    () => 'More Marked cards means juicier bounty hits!',
  ],
  'craft-oil-3': [
    () => 'Drizzling extra Fire oil on cards to fan the flames!',
    () => 'Soaking cards in Fire boost for toasty combos!',
    () => 'Fueling our Fire build with sizzling card upgrades!',
  ],
  'craft-powder-3': [
    () => 'Packing Blast powder onto cards for bigger booms!',
    () => 'Sprinkling boom dust on our deck — kaboom!',
    () => 'More Blast cards for our noisy Blast build!',
  ],
  'craft-prism-3': [
    c => `Polishing prism cards to supercharge our ${c.build.tag}!`,
    () => 'Adding crystal shine to pump up our Laser beams!',
    () => 'Sparkly prism cards made just for our beam kit!',
  ],
  'craft-links-2': [
    () => 'Weaving extra Links right into the start of fights!',
    () => 'More starting Links = instant chain fireworks!',
    () => 'Tying extra Links together for our Links build!',
  ],
  'craft-wild-2': [
    () => 'Tucking handy Wild cards in for breezy Matches!',
    () => 'Two Wild cards so tricky boards melt like butter!',
    () => 'Pocket Wilds to keep our Match streak rolling!',
  ],
  'craft-repaint-8': [
    c => `Painting 8 cards one color so our ${c.build.tag} goes wild!`,
    () => 'Matching deck colors so easy Matches jump right off the board!',
    () => 'Splashing matching paint across 8 cards — combo fuel!',
  ],
  'craft-mirror-3': [
    () => 'Adding Copy marks to make more identical cards!',
    c => `Handy Copy marks right on cue for our ${c.build.tag}!`,
    () => 'Double-vision deck upgrade — Copy marks for identical Matches!',
  ],
  'craft-time-3': [
    () => 'Buying extra clock breathing room for calmer Matches!',
    () => 'Winding up bonus seconds so we never feel rushed!',
    () => 'More time on the clock — cozy and stress-free!',
  ],
};

const REASON_TEMPLATES: Readonly<Record<AutoBuyReasonKind, readonly NoteTemplate[]>> = {
  free_gift: [
    () => 'Ooh, a 0-coin freebie — yoink!',
    c => `Free loot for our ${c.build.tag}? Don't mind if I do!`,
    () => 'On the house! Scooping this up right away!',
    () => 'Free sticker on the shelf — straight into the bag!',
    c => `Zero coins and it helps our ${c.lane} kit — snag!`,
    () => 'Free treasure? My favorite price in the whole Shop!',
  ],
  locked_pickup: [
    () => 'Grabbing the card you locked — got your back!',
    () => 'Picking up your saved card right off the shelf!',
    () => 'You kept this one for a reason — bagging it now!',
    () => 'Snatching your locked pick before it slips away!',
    () => 'Locked and loaded — tucked safely into your build!',
  ],
  weapon_upgrade: [
    c => `Leveling ${c.itemName} up to Lv ${c.nextLv} — zero belt slots needed!`,
    c => `Big power bump! ${c.itemName} climbs to Lv ${c.nextLv}!`,
    c => `Upgrading our ${c.lane} star straight to Lv ${c.nextLv}!`,
    c => `Fresh Lv ${c.nextLv} upgrade for ${c.itemName} — juicy jump!`,
    c => `Pushing ${c.itemName} to Lv ${c.nextLv} — hits way harder now!`,
  ],
  weapon_capstone: [
    c => `MAX LEVEL! ${c.itemName} hits Lv 5 — huge capstone spike!`,
    c => `Lv 5 unlocked on ${c.itemName} — foes are in trouble now!`,
    c => `Crowning ${c.itemName} at max Lv 5 for our ${c.build.tag}!`,
    c => `Full Lv 5 glow-up on ${c.itemName} — unstoppable!`,
  ],
  signature: [
    c => `${c.fighter}'s signature treasure — instant must-grab!`,
    c => `Made especially for ${c.fighter}! Straight in the bag!`,
    c => `Signature gear spotted! Supercharging ${c.fighter}!`,
    c => `A custom-fit ${c.fighter} relic — total jackpot!`,
    c => `Ooh, ${c.fighter}'s favorite toy — had to grab it!`,
  ],
  coupon_first: [
    () => 'Grabbing discounts first so the rest costs less!',
    () => 'Coupon first, shopping spree second — big-brain thrift!',
    () => 'Clipping coupons now to save coins on every pick!',
    () => 'Smart shopper move: 10% off everything from here on!',
    () => 'Snagging the discount card before spending a dime!',
  ],
  duplicator_mirror: [
    () => 'Next item doubles up — setting up a two-for-one!',
    () => 'Grabbing the mirror so our next relic comes in pairs!',
    () => 'Mirror magic ready! Next pickup gets cloned!',
    () => 'Prepping a shiny double-copy for our next treasure!',
  ],
  master_anvil: [
    () => 'Free weapon evolution incoming — huge power leap!',
    () => 'Snagging an instant evolution spark for our weapons!',
    () => 'Hammer time! Upgrading a weapon to its evolved form!',
    () => 'Shiny anvil spotted — big weapon glow-up ahead!',
  ],
  lucky_bunny: [
    () => 'Free Rolls every Shop? This bunny pays for itself!',
    () => 'Hopping on Clover Bunny for extra free Shop Rolls!',
    () => 'Two free Rolls every Shop — adorable AND thrifty!',
    () => 'Adopting Clover Bunny for extra free Rolls every visit!',
  ],
  lane_multiplier: [
    c => c.sameLane
      ? `Boosting our ${c.lane} damage since we're a ${c.build.tag}!`
      : `Supercharging ${c.lane} damage to turbo-charge our ${c.build.tag}!`,
    c => `Supercharging ${c.lane} hits to fuel our ${c.build.tag}!`,
    c => `Pumping up ${c.lane} power — dream match for our build!`,
    c => `More ${c.lane} oomph! Our ${c.build.tag} eats this right up!`,
    c => `Stacking ${c.lane} multiplier — numbers go brrr!`,
    c => `Tailor-made for our ${c.build.tag}: extra ${c.lane} punch!`,
  ],
  loop_bridge: [
    c => `Turns our ${c.fromLane} into extra ${c.toLane} — sweet combo!`,
    c => `Linking ${c.fromLane} straight into ${c.toLane} fireworks!`,
    c => `Now our ${c.fromLane} feeds ${c.toLane} too — chain city!`,
    c => `Bridging ${c.fromLane} to ${c.toLane} for silly cascades!`,
    c => `Combo glue! ${c.fromLane} now sparks bonus ${c.toLane}!`,
    c => `Spinning our ${c.fromLane} into juicy ${c.toLane} hits!`,
  ],
  primary_weapon: [
    c => `Adding fresh ${c.lane} firepower for our ${c.build.tag}!`,
    c => `Fits our ${c.build.tag} like a cozy mitten!`,
    c => `More ${c.lane} punch on the belt — foes won't like this!`,
    c => `Snapping up a shiny ${c.lane} weapon for the crew!`,
    c => `Right in our ${c.lane} lane — easy belt upgrade!`,
    c => `Powering up our ${c.build.tag} with extra ${c.lane} zaps!`,
  ],
  primary_relic: [
    c => c.sameLane
      ? `Boosting our ${c.lane} engine since we're a ${c.build.tag}!`
      : `Adding juicy ${c.lane} punch to back up our ${c.build.tag}!`,
    c => `Sweet ${c.lane} synergy — makes every Match hit harder!`,
    c => c.sameLane
      ? `Built for a ${c.build.tag}! Turning up the ${c.lane} dial!`
      : `Great ${c.lane} helper to power up our ${c.build.tag}!`,
    c => c.sameLane
      ? `More ${c.lane} juice for our ${c.build.tag} — yes!`
      : `Mixing in ${c.lane} juice to cheer on our ${c.build.tag}!`,
    c => `Tightening our ${c.lane} combo for bigger chains!`,
    c => `Cheering on our ${c.lane} weapons with extra spice!`,
  ],
  universal_weapon: [
    () => 'A trusty all-star weapon that makes any belt shine!',
    c => `Handy helper that plays super nice with our ${c.build.tag}!`,
    () => 'Great all-rounder to round out our weapon rack!',
    () => 'Bonus value on every Match — easy yes!',
    () => 'Crowd-favorite gear that lifts the whole squad!',
  ],
  tile_forge: [
    c => `Upgrading our best center spot for our ${c.build.tag}!`,
    () => 'Powering up prime board real estate — zero risk!',
    () => 'Enchanting a comfy middle tile for nonstop triggers!',
    () => 'Stamping permanent magic onto our favorite board spot!',
  ],
  deck_craft: [
    c => `Upgrading our deck to cheer on our ${c.build.tag}!`,
    () => 'Giving our cards a cozy little workshop tune-up!',
    () => 'Polishing the deck so future Matches pop even harder!',
    c => `Fresh deck upgrade tuned right for our ${c.lane} plan!`,
  ],
  survival_gem: [
    () => 'Safety net secured! Keeps our climb cozy and alive!',
    () => 'Extra heart insurance so nothing ruins our streak!',
    () => 'Cozy protection for the tougher floors ahead!',
    () => 'Always nice to pack a backup lifeline in the bag!',
    () => 'Guarding our hearts — future us will say thanks!',
  ],
  econ_gem: [
    () => 'Growing our coin stash for even juicier Shops later!',
    () => 'A little coin snowball — pays off big down the road!',
    () => 'Smart savings! Extra coins mean bigger splurges soon!',
    () => 'Planting a money tree for the next few floors!',
    () => 'More coins in the jar = more treats next Shop!',
  ],
  power_gem: [
    c => `Solid power boost that lifts our whole ${c.build.tag}!`,
    () => 'Clean all-around upgrade with zero downside!',
    () => 'Easy damage bump — every Match just got chunkier!',
    c => `Nice extra punch to help our ${c.build.tag} soar!`,
    () => 'Tucking a reliable power gem right into our pocket!',
    () => 'Simple, strong, zero catch — straight in the bag!',
  ],
  roll_dodged_danger: [
    c => `Dodged ${c.dodged}! Rolling for friendlier goodies!`,
    c => `Nope to ${c.dodged} — shuffling up safer loot!`,
    c => `Skipped risky ${c.dodged} to hunt for ${c.build.name} gear!`,
    c => `Steered clear of ${c.dodged} — fresh shelf incoming!`,
    c => `Left ${c.dodged} behind! Rolling for cozy upgrades!`,
    c => `No traps for us (${c.dodged}) — spinning a fresh shelf!`,
  ],
  roll_free: [
    c => `Free roll! Peek-a-boo for more ${c.build.name} toys!`,
    c => `Spinning our free roll to hunt ${c.build.name} loot!`,
    () => 'Costs 0 coins — let’s see what else is in the back!',
    c => `Free shelf refresh! Fingers crossed for ${c.build.name} gems!`,
    () => 'Why not spin a free roll? Fresh treats incoming!',
    c => `Zero-coin shuffle! Digging for ${c.build.tag} goodies!`,
  ],
  roll_paid: [
    c => `Nothing screamed "${c.build.tag}" — rolling a fresh shelf!`,
    c => `Passing on off-build filler to hunt ${c.build.name} loot!`,
    c => `Shuffling up ${LAB_SHOP_SIZE} new picks for our ${c.build.tag}!`,
    c => `Saving slots for better ${c.build.name} synergy — roll!`,
    c => `Meh shelf! Digging deeper for shiny ${c.build.name} gear!`,
    c => `Let's peek at ${LAB_SHOP_SIZE} new cards that love our ${c.build.tag}!`,
  ],
};

const BONE_DICE_FREE_ROLL_TEMPLATES: readonly NoteTemplate[] = [
  c => `0 coins (costs ${c.rollHearts} ${c.rollHearts === 1 ? 'heart' : 'hearts'}) — Bone Dice boosts our damage!`,
  c => `Free coin Roll (−${c.rollHearts} ${c.rollHearts === 1 ? 'heart' : 'hearts'}) to power up Bone Dice!`,
  c => `Spending ${c.rollHearts} ${c.rollHearts === 1 ? 'heart' : 'hearts'} on a 0-coin Roll for Bone Dice power!`,
];

const BONE_DICE_PAID_ROLL_TEMPLATES: readonly NoteTemplate[] = [
  c => `Spending ${c.rollCost} coins and ${c.rollHearts} ${c.rollHearts === 1 ? 'heart' : 'hearts'} to refresh the shelf and feed Bone Dice!`,
  c => `Paid Roll (−${c.rollHearts} ${c.rollHearts === 1 ? 'heart' : 'hearts'}) — digging for ${c.build.name} loot and Bone Dice power!`,
  c => `Shuffling up ${LAB_SHOP_SIZE} new picks (−${c.rollHearts} ${c.rollHearts === 1 ? 'heart' : 'hearts'}) to power up Bone Dice!`,
];

const BONE_DICE_DODGE_ROLL_TEMPLATES: readonly NoteTemplate[] = [
  c => `Dodged ${c.dodged}! Spending ${c.rollHearts} ${c.rollHearts === 1 ? 'heart' : 'hearts'} on a Bone Dice Roll for safer loot!`,
  c => `Skipped risky ${c.dodged} — rolling (−${c.rollHearts} ${c.rollHearts === 1 ? 'heart' : 'hearts'}) for ${c.build.name} gear and Bone Dice power!`,
  c => `Steered clear of ${c.dodged} with a Bone Dice Roll (−${c.rollHearts} ${c.rollHearts === 1 ? 'heart' : 'hearts'})!`,
];

/**
 * Generates a short, fun, non-repeating rationale line for a single Auto Buy step.
 */
export const formatAutoBuyNote = (params: {
  run: LabRunState;
  action: AutoBuyAction;
  itemName: string;
  stepIndex: number;
  usedKeys?: Set<string>;
}): string => {
  const { run, action, itemName, stepIndex, usedKeys } = params;
  const build = getAutoBuyBuildIdentity(run);
  const meta: AutoBuyReasonMeta = action.meta;
  const lane = meta.matchedLane ? LANE_WORD[meta.matchedLane] : build.name;
  const fromLane = meta.bridgeFrom ? LANE_WORD[meta.bridgeFrom] : build.name;
  const toLane = meta.bridgeTo ? LANE_WORD[meta.bridgeTo] : lane;

  const ctx: NoteContext = {
    build,
    lane,
    sameLane: lane.toLowerCase() === build.name.toLowerCase(),
    fromLane,
    toLane,
    itemName,
    nextLv: meta.upgradeToLevel ?? 2,
    dodged: meta.dodgedItemName ?? 'a risky card',
    floor: run.floor,
    fighter: run.fighter,
    rollCost: meta.rollCost ?? 0,
    rollHearts: labRollHearts(run),
  };

  const seedKey = `${run.seed}:${run.floor}:${stepIndex}:${itemName}:${meta.reason}`;

  if (ctx.rollHearts > 0) {
    if (meta.reason === 'roll_free') {
      return pickUnused('roll_free_bone_dice', BONE_DICE_FREE_ROLL_TEMPLATES, ctx, seedKey, usedKeys);
    }
    if (meta.reason === 'roll_paid') {
      return pickUnused('roll_paid_bone_dice', BONE_DICE_PAID_ROLL_TEMPLATES, ctx, seedKey, usedKeys);
    }
    if (meta.reason === 'roll_dodged_danger') {
      return pickUnused('roll_dodged_bone_dice', BONE_DICE_DODGE_ROLL_TEMPLATES, ctx, seedKey, usedKeys);
    }
  }

  // Use craft-specific cutesy templates whenever available (Glass, Gold, Retrigger, Bolt, Trim, etc.)
  if ((meta.reason === 'deck_craft' || meta.reason === 'tile_forge') && meta.craftId) {
    const special = CRAFT_SPECIAL_TEMPLATES[meta.craftId];
    if (special) {
      return pickUnused(`craft:${meta.craftId}`, special, ctx, seedKey, usedKeys);
    }
  }

  const bucket = REASON_TEMPLATES[meta.reason] ?? REASON_TEMPLATES.power_gem;
  return pickUnused(meta.reason, bucket, ctx, seedKey, usedKeys);
};

// ─── Finish Sign-Off Lines ───────────────────────────────────────────────────

const DONE_BOUGHT_TEMPLATES: readonly ((n: number, floor: number, build: AutoBuyBuildIdentity) => string)[] = [
  (n, f) => `${n === 1 ? '1 goodie' : `${n} goodies`} bagged for Floor\u00A0${f}!`,
  (n, f, b) => `Locked in! ${b.tag} ready for Floor\u00A0${f}!`,
  (n, f) => `Cozy haul of ${n} — off to Floor\u00A0${f}!`,
  (n, f, b) => `${n} shiny ${n === 1 ? 'pick' : 'picks'} — ${b.name} time on Floor\u00A0${f}!`,
  (n, f) => `Done! ${n} ${n === 1 ? 'upgrade' : 'upgrades'} ready for Floor\u00A0${f}!`,
  (n, f) => `Bag packed with ${n} — ready for Floor\u00A0${f}!`,
];

const DONE_PIG_RESERVE_TEMPLATES: readonly ((n: number, coins: number) => string)[] = [
  (n, c) => `Kept ${c} coins cozy for bonus Pig damage!`,
  (n, c) => `Saved ${c} coins so Piggy hits extra hard!`,
  (n, c) => `Piggy bank safe at ${c} coins — ready!`,
];

const DONE_WINDOW_SHOP_TEMPLATES: readonly ((floor: number) => string)[] = [
  f => `Saving your coins for Floor\u00A0${f}!`,
  f => `Coin pouch stays safe for Floor\u00A0${f}!`,
  f => `Passed on filler — off to Floor\u00A0${f}!`,
];

/**
 * Generates a short celebratory sign-off once Auto Buy finishes its sweep cleanly.
 */
export const formatAutoBuyDoneLine = (params: {
  run: LabRunState;
  boughtCount: number;
}): string => {
  const { run, boughtCount } = params;
  const build = getAutoBuyBuildIdentity(run);
  const reserve = autoBuyCoinReserve(run);
  const hash = hashString(`done:${run.seed}:${run.floor}:${boughtCount}:${run.coins}`);

  if (run.fighter === 'Plump Pig' && reserve > 0 && run.coins >= reserve) {
    return DONE_PIG_RESERVE_TEMPLATES[hash % DONE_PIG_RESERVE_TEMPLATES.length](boughtCount, run.coins);
  }
  if (boughtCount > 0) {
    return DONE_BOUGHT_TEMPLATES[hash % DONE_BOUGHT_TEMPLATES.length](boughtCount, run.floor, build);
  }
  return DONE_WINDOW_SHOP_TEMPLATES[hash % DONE_WINDOW_SHOP_TEMPLATES.length](run.floor);
};
