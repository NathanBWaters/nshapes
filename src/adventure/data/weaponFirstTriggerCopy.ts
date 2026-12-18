/**
 * First-time weapon trigger stories for every single Armory weapon (all 69).
 *
 * Shown strictly ONCE per player (persisted via `seenCoachMarks` as
 * `weapon_first_trigger:<weaponId>`) during a brief slow-mo spotlight moment
 * when an equipped weapon fires for the first time in real combat, so players
 * immediately learn *why* it triggered and *what* it paid out.
 */
import type { RunEvent, RunState } from '../types';
import type { TrickKind } from '../rules/types';
import { ownerOfEvent } from './weaponGuide';
import { UNDERSTUDY_ID } from './adventureWeapons';

export const WEAPON_FIRST_TRIGGER_PREFIX = 'weapon_first_trigger:';

export const weaponFirstTriggerCoachKey = (weaponId: string): string =>
  `${WEAPON_FIRST_TRIGGER_PREFIX}${weaponId}`;

/**
 * Plain-English, 1-sentence "WHY it just triggered + WHAT it did!" stories
 * for all 69 Armory weapons. Uses canonical color names (Orange, Blue, Purple —
 * never "Pink") and zero math-soup jargon.
 */
export const WEAPON_FIRST_TRIGGER_COPY: Readonly<Record<string, string>> = {
  // ── Classic / Core Armory (24) ────────────────────────────────────────────
  'blast-powder': 'BOOM! You matched 3 Circles — Blast Powder blew up every touching card for bonus damage!',
  'field-stone': 'BIGGER BOARD! Field Stone added extra cards to your board so you have more matches to spot!',
  'growth-seed': 'BLOOM! Growth Seed added a fresh card to your board and powered up every card in play!',
  'flint-spark': 'WILDFIRE! 3 Orange cards ignited touching cards and scorched your spots!',
  'life-vessel': 'HEART BOOST! Life Vessel gave you extra max hearts and can heal a heart when you match!',
  'mending-charm': 'MENDED! Mending Charm healed a heart — or gave you a protective Shield at full hearts!',
  'crystal-orb': 'TIME STOP! Using a hint triggered Crystal Orb to briefly freeze the clock and enemy!',
  'seeker-lens': "SHARP EYE! Seeker Lens boosted your hit with every unspent hint you're holding!",
  'fortunes-favor': "WINDFALL! Fortune's Favor dropped bonus coins and turns a card Gold every 3rd match!",
  'chrono-shard': 'TIME BEND! Chrono Shard slows timed clocks — or adds extra match damage on untimed fights!',
  'time-drop': 'EXTRA TIME! Time Drop added bonus seconds to the clock — or extra damage on untimed fights!',
  'prismatic-ray': "ZAP! Your match fired Prismatic Ray's laser straight across an entire row or column!",
  'chaos-shard': 'RICOCHET! Chaos Shard bounced wild energy into extra cards for free bonus damage!',
  'echo-stone': 'ECHO! Echo Stone automatically cleared a bonus Echo Match and fired your weapons again!',
  'chain-reaction': 'DOUBLE ECHO! Chain Reaction triggered bonus Echo Matches that can chain twice in a row!',
  'temporal-rift': 'RIFT ECHO! Gaining extra time triggered Temporal Rift to unleash a bonus Echo Match!',
  'soul-harvest': 'SOUL HARVEST! Clearing extra cards healed you and struck the enemy right back!',
  'cascade-core': "FIERY ECHO! Cascade Core's bonus Echo Match sparked flames onto another card!",
  'fortunes-blessing': "GILDED! Fortune's Blessing turned a card Gold, paid bonus coins, and can turn coins into hints!",
  'life-link': 'LIFE PULSE! Fighting at full hearts — or taking a hit — blasted extra cards and linked a pair!',
  connector: 'LINKED! Link Stone tied two spots together so clearing either card breaks both for bonus damage!',
  'web-weaver': 'WEB SNAP! Breaking linked cards made Web Spinner strike the enemy for bonus damage!',
  'echo-chamber': 'CHRONO LINK! Snapping linked cards gave you extra clock time — or bonus damage if untimed!',
  'neural-network': 'BRANCHED LINK! Neural Network chained linked spots together and struck hard when they snapped!',

  // ── Adventure Damage & Tricks (21) ────────────────────────────────────────
  'rainbow-charm': 'RAINBOW! Matching Orange, Blue & Purple supercharged your hit!',
  'clarity-lens': 'CLARITY! Every few matches, Clarity Lens makes one trait match across the board and powers up every card!',
  'war-drum': 'WAR DRUM! Matching 3 times fast slammed the enemy and powered up every card on the board!',
  'amplifier-coil': 'AMPLIFIED! Amplifier Coil shocked the enemy and doubled your very next weapon trigger!',
  pinata: 'PIÑATA CRACKED! Matching the Piñata card twice burst it open for big bonus damage!',
  'catalyst-prism': 'PRISM SURGE! Matching all 3 colors dealt bonus damage, made a Holo card, and charged evolutions!',
  'rally-horn': 'RALLY! Your wave opener and every 4th match sound Rally Horn for a big bonus hit!',
  'revenge-linker': 'TRIPWIRE! Every 4th match, trap clear, or lost heart makes Revenge Linker blast and link cards!',
  magnet: 'MARKED HIT! Including the Marked card in your match paid bonus damage!',
  'bounty-poster': 'BOUNTY CLAIMED! Matching cards with the Wanted trait paid bonus damage for each one!',
  'mirror-shard': 'MIRROR HIT! Reusing a spot from your last match dealt bonus damage and powered up that spot!',
  'odd-one-out': 'ODD ONE OUT! Matching 3 nearly identical cards with just 1 trait different paid bonus damage!',
  'devils-bargain': "BOLD BARGAIN! Every missing heart powers up Devil's Bargain for heavier damage on every match!",
  snowball: 'SNOWBALL! Clean matches in a row stack extra damage on every hit!',
  'collectors-album': 'PAGE STAMPED! Matching 1 differing trait stamped your Album — finish every page for a huge hit!',
  'wild-card': 'WILD MATCH! Using a shimmering Wild Card completed your match and powered up the whole board!',
  'twin-seed': 'TWIN POP! Matching one Twin card automatically popped its matching Twin for free bonus damage!',
  'glass-sword': 'RAZOR EDGE! Fast, clean matches let Glass Sword slice for heavy bonus damage before it shatters!',
  'fog-lantern': 'FOG LIFTED! Waiting for the face-down Fog card to flip turned it into a big bonus-damage card!',
  understudy: 'ENCORE COPY! Understudy copied the weapon sitting directly to its left and fired its power too!',
  'encore-mask': 'CURTAIN CALL! An evolution powered up or finished, so Encore Mask blasted and boosted your next match!',

  // ── Board Gambles & Spatial Tactics (24) ──────────────────────────────────
  'cursed-idol': 'CURSE BROKEN! Matching a lifted Cursed card paid huge bonus damage and a big multiplier!',
  'chain-gang': 'CHAINS BROKEN! Matching both chained cards in the same match unleashed big bonus damage!',
  'thorn-bush': 'THORNS CLEARED! Matching the thorny card before its timer ran out paid big bonus damage!',
  rust: 'GOLDEN RUST! Letting the oldest card age until it turned golden paid huge bonus damage and coins!',
  'tar-pit': 'TAR BONUS! Matching inside the Sticky Tar row dealt extra damage — hit Sticky cards twice to clear!',
  decoy: 'DECOY CAUGHT! Matching the hidden near-twin pair together paid massive bonus damage!',
  'long-fuse': 'SHORT FUSE! Matching the red-hot fuse card in its final seconds paid big damage and lit 2 fires!',
  'ice-block': 'ICE THAWED! Matching the freshly thawed Holo Ice card unleashed huge bonus damage!',
  'greedy-chest': 'JACKPOT! Cracking open the Greedy Chest paid all the bonus damage and coins it grew while waiting!',
  tightrope: 'ON THE ROPE! Matching on or beside your last match spots kept your Tightrope bonus rolling!',
  'hot-potato': 'HOT TOSS! Matching the jumping Hot Potato paid fiery bonus damage and lit another card on fire!',
  'card-lasso': "WIDE LASSO! Trapping untouched cards inside your match's box dealt bonus damage and powered them up!",
  'bowling-ball': 'STRIKE LANE! Lining up matched cards in one row or column bowled through the lane for bonus damage!',
  'board-pendulum': 'PENDULUM SWING! Alternating between the top and bottom halves stacked damage and blasted middle cards!',
  'long-shot': 'LONG SHOT! Matching 3 non-touching cards multiplied your damage for every card sitting between them!',
  'bingo-card': 'BINGO! Finishing a stamped row, column, or diagonal blasted that entire line for escalating damage!',
  'falling-tiles': 'GRAVITY DROP! Cards dropped down into cleared spots and gained extra Card Power for every row fallen!',
  'trash-compactor': 'CRUSHED! Trash Compactor squeezed the board for crush damage — hit 6 cards for a giant Board Wipe!',
  'giant-card': 'GIANT SMASH! Including the oversized 2×2 Giant Card in your match tripled your damage!',
  'paint-roller': 'PAINT SPLASH! Matching 3 cards of the same color painted every touching card that color with extra power!',
  'neat-freak': 'NEAT CLUSTER! Matching 3 touching cards on your auto-sorted board multiplied your hit!',
  'polar-opposites': 'OPPOSITES ATTRACT! Sharing zero colors or zero shapes with your last match doubled your damage!',
  'keystone-crown': 'CROWNED HUB! You matched the Crowned card — it always marks the card in the most live matches!',
  'golden-goose': 'GOLDEN HATCH! Matching without touching the Golden Egg hatched a fresh Holo or Gold card!',
};

/** Resolve the 1-sentence first-trigger story for any Armory weapon (reflects Understudy's copied left weapon if provided). */
export const weaponFirstTriggerCopy = (weaponId: string, mirroredWeaponName?: string | null): string | null => {
  if (weaponId === UNDERSTUDY_ID && mirroredWeaponName) {
    return `ENCORE COPY! Understudy copied ${mirroredWeaponName} to its left and fired its power too!`;
  }
  return WEAPON_FIRST_TRIGGER_COPY[weaponId] ?? null;
};

/** Canonical map from every engine `TrickKind` payout to its owning Armory weapon ID. */
export const TRICK_KIND_TO_WEAPON_ID: Readonly<Record<TrickKind, string>> = {
  magnet: 'magnet',
  bounty: 'bounty-poster',
  mirror: 'mirror-shard',
  odd: 'odd-one-out',
  album: 'collectors-album',
  twin: 'twin-seed',
  fog: 'fog-lantern',
  curse: 'cursed-idol',
  chain: 'chain-gang',
  thorn: 'thorn-bush',
  rust: 'rust',
  tar: 'tar-pit',
  decoy: 'decoy',
  fuse: 'long-fuse',
  ice: 'ice-block',
  chest: 'greedy-chest',
  tightrope: 'tightrope',
  potato: 'hot-potato',
  wild: 'wild-card',
  lasso: 'card-lasso',
  bowling: 'bowling-ball',
  pendulum: 'board-pendulum',
  long_shot: 'long-shot',
  bingo: 'bingo-card',
  gravity: 'falling-tiles',
  compactor: 'trash-compactor',
  giant_card: 'giant-card',
  paint_roller: 'paint-roller',
  neat_freak: 'neat-freak',
  polar_opposites: 'polar-opposites',
  keystone: 'keystone-crown',
  golden_goose: 'golden-goose',
};

/**
 * Passive/always-on weapons whose primary effect is active continuously from
 * match 1 (e.g., extra starting board size or timed clock slow) rather than
 * waiting on a rare proc. Kept lower priority than active event/trick triggers.
 */
const ALWAYS_ON_PASSIVE_WEAPONS = new Set<string>(['field-stone', 'chrono-shard']);

/** Event types that belong to evolutions or generic damage/loss rather than a base weapon first-trigger. */
const SKIP_EVENT_TYPES = new Set<string>(['evolution_start', 'evolution_end', 'evolution_ascend', 'hurt', 'foe_strike']);

/** Negative/penalty callouts that must never trigger a celebratory weapon first-trigger banner. */
const NEGATIVE_CALLOUT_RE = /shattered|bite|cracked|burnt out|off the rope|spreads/i;

export interface WeaponTriggerSnapshot {
  matches: number;
  ignitionId: number | null;
  ownTriggers: Readonly<Record<string, number>>;
  trickPayouts: Readonly<Partial<Record<TrickKind, number>>>;
}

export const snapshotWeaponTriggerState = (run: RunState): WeaponTriggerSnapshot => ({
  matches: run.matches,
  ignitionId: run.lastSetIgnition?.id ?? null,
  ownTriggers: { ...(run.fightMetrics?.ownTriggers ?? {}) },
  trickPayouts: { ...(run.fightMetrics?.trickPayouts ?? {}) },
});

const parseWeaponIdFromSource = (
  source: string | undefined,
  weapons: readonly { id: string }[]
): string | null => {
  if (!source) return null;
  const base = source.split('#')[0];
  if (base.startsWith('weapon:')) return base.slice(7);
  const heldMatch = /^w(\d+):(.*)$/.exec(base);
  if (heldMatch) {
    const idx = Number(heldMatch[1]);
    return weapons[idx]?.id ?? heldMatch[2] ?? null;
  }
  return null;
};

/**
 * Inspect fresh combat events, `lastSetIgnition`, and `fightMetrics` deltas to find
 * equipped Armory weapons that genuinely fired during the latest player action.
 *
 * Returns deduplicated equipped weapon IDs in priority order:
 *   1. Direct active procs (blast/fire/laser/ricochet/echo/heal/trick payouts/rule triggers/belt badges)
 *   2. Understudy (when its copied left neighbor just fired)
 *   3. Always-on passive weapons (`field-stone`, `chrono-shard`, `life-vessel` once player is matching)
 */
export const detectTriggeredWeaponIds = (
  prev: WeaponTriggerSnapshot,
  run: RunState,
  freshEvents: readonly RunEvent[]
): string[] => {
  if (run.weapons.length === 0) return [];
  const heldIds = run.weapons.map(w => w.id);
  const heldSet = new Set(heldIds);
  const active: string[] = [];
  const passive: string[] = [];

  const pushActive = (id: string | null | undefined) => {
    if (!id || !heldSet.has(id) || !(id in WEAPON_FIRST_TRIGGER_COPY)) return;
    if (!active.includes(id)) active.push(id);
  };
  const pushPassive = (id: string) => {
    if (!heldSet.has(id) || !(id in WEAPON_FIRST_TRIGGER_COPY)) return;
    if (!active.includes(id) && !passive.includes(id)) passive.push(id);
  };

  // Never celebrate wave-0 setup events before the player takes a real action
  // (match, hint freeze, fog lift, retaliation, etc.).
  const matchAdvanced = run.matches > prev.matches;
  const hasInteractiveEvent = freshEvents.some(
    e =>
      !SKIP_EVENT_TYPES.has(e.type) &&
      (e.type === 'freeze' ||
        e.text === 'Time Stop!' ||
        e.text === 'Revenge!' ||
        e.text === 'The fog lifts' ||
        e.type === 'blast' ||
        e.type === 'fire' ||
        e.type === 'laser' ||
        e.type === 'ricochet' ||
        e.type === 'echo')
  );
  if (run.matches === 0 && !hasInteractiveEvent) return [];

  // 1. Fresh RunEvents (skip pure setup spawns like wave-start Piñata before match 1)
  for (const e of freshEvents) {
    if (SKIP_EVENT_TYPES.has(e.type)) continue;
    if (e.text && NEGATIVE_CALLOUT_RE.test(e.text)) continue;
    if (e.type === 'rule' && typeof e.amount === 'number' && e.amount < 0) continue;
    // Ignore passive Piñata spawning until a Piñata actually breaks or matches occur
    if (e.type === 'pinata' && !matchAdvanced) continue;

    const fromSource = parseWeaponIdFromSource(e.source, run.weapons);
    if (fromSource) {
      // For Piñata, wait until a Piñata is actually cracked (`pinata_break`) rather than merely hung
      if (fromSource === 'pinata' && e.type === 'pinata') continue;
      pushActive(fromSource);
    }

    const owner = ownerOfEvent(e.type, e.text, heldIds);
    if (owner) {
      if (owner === 'pinata' && e.type === 'pinata') continue;
      pushActive(owner);
    }

    // Multi-owner stat events (e.g., if player holds chain-reaction/cascade-core/temporal-rift or link weapons)
    if (e.type === 'echo') {
      for (const id of ['echo-stone', 'chain-reaction', 'cascade-core', 'temporal-rift']) {
        if (heldSet.has(id)) pushActive(id);
      }
    } else if (e.type === 'links_snapped' || e.type === 'link_burst') {
      for (const id of ['connector', 'web-weaver', 'echo-chamber', 'neural-network']) {
        if (heldSet.has(id)) pushActive(id);
      }
    } else if (e.type === 'time_gain') {
      for (const id of ['time-drop', 'temporal-rift', 'echo-chamber']) {
        if (heldSet.has(id)) pushActive(id);
      }
    } else if (e.type === 'heal') {
      for (const id of ['mending-charm', 'life-vessel', 'soul-harvest']) {
        if (heldSet.has(id)) pushActive(id);
      }
    } else if (e.type === 'ricochet') {
      for (const id of ['chaos-shard', 'soul-harvest']) {
        if (heldSet.has(id)) pushActive(id);
      }
    } else if (e.type === 'freeze' && heldSet.has('crystal-orb')) {
      pushActive('crystal-orb');
    }
  }

  // 2. Engine-tracked `fightMetrics.ownTriggers` deltas
  const curOwn = run.fightMetrics?.ownTriggers ?? {};
  for (const [wid, count] of Object.entries(curOwn)) {
    const before = prev.ownTriggers[wid] ?? 0;
    if (count > before) {
      // Piñata's own rule fires to *hang* a Piñata; wait for actual `pinata_break` / damage payout to celebrate!
      if (wid === 'pinata') continue;
      pushActive(wid);
    }
  }

  // 3. Engine-tracked `fightMetrics.trickPayouts` deltas (covers all 32 TrickKind weapons!)
  const curTricks = run.fightMetrics?.trickPayouts ?? {};
  for (const [kind, count] of Object.entries(curTricks) as [TrickKind, number | undefined][]) {
    const before = prev.trickPayouts[kind] ?? 0;
    if ((count ?? 0) > before) {
      pushActive(TRICK_KIND_TO_WEAPON_ID[kind]);
    }
  }

  // 4. `lastSetIgnition` breakdown (catches Snowball, Glass Sword, Devil's Bargain, Rainbow Charm,
  //    Seeker Lens held hints, Piñata crack damage, Chrono Shard untimed bonus, Time Drop untimed bonus, etc.)
  const ign = run.lastSetIgnition;
  if (ign && ign.id !== prev.ignitionId) {
    if (ign.beltBadges) {
      for (const wid of Object.keys(ign.beltBadges)) {
        const badgeText = ign.beltBadges[wid]?.text ?? '';
        if (wid === 'pinata' && badgeText === 'ARMOR') continue;
        if (badgeText.startsWith('-') || /^×0\./.test(badgeText)) continue;
        pushActive(wid);
      }
    }
    for (const item of ign.math.flatItems ?? []) {
      if (item.amount > 0 && item.sourceRef?.startsWith('weapon:')) {
        pushActive(item.sourceRef.slice(7));
      } else if (item.amount > 0 && item.label === 'Clock Slow' && heldSet.has('chrono-shard')) {
        pushActive('chrono-shard');
      } else if (item.amount > 0 && item.sourceRef === 'bonus:time_surge') {
        if (heldSet.has('time-drop')) pushActive('time-drop');
        if (heldSet.has('temporal-rift')) pushActive('temporal-rift');
      }
    }
    for (const item of ign.math.multItems ?? []) {
      if (item.amount > 1.005 && item.sourceRef?.startsWith('weapon:')) {
        pushActive(item.sourceRef.slice(7));
      }
    }
    for (const item of ign.followUps ?? []) {
      if (item.amount > 0 && item.sourceRef?.startsWith('weapon:')) {
        pushActive(item.sourceRef.slice(7));
      }
    }
    for (const item of ign.math.cardPowerItems ?? []) {
      if (item.amount > 0 && item.sourceRef?.startsWith('weapon:')) {
        pushActive(item.sourceRef.slice(7));
      }
    }
    for (const item of ign.math.slotBonusItems ?? []) {
      if (item.amount > 0 && item.sourceRef?.startsWith('weapon:')) {
        pushActive(item.sourceRef.slice(7));
      }
    }
  }

  // 5. Understudy: if it sits to the right of a weapon that just fired, it copied that trigger too
  const understudyIdx = heldIds.indexOf(UNDERSTUDY_ID);
  if (understudyIdx > 0) {
    const leftId = heldIds[understudyIdx - 1];
    if (leftId && leftId !== UNDERSTUDY_ID && active.includes(leftId)) {
      pushActive(UNDERSTUDY_ID);
    }
  }

  // 6. Always-on passive weapons once the player makes a match (lower priority than active procs)
  if (matchAdvanced) {
    for (const id of heldIds) {
      if (ALWAYS_ON_PASSIVE_WEAPONS.has(id)) pushPassive(id);
    }
    if (heldSet.has('life-vessel') && run.matches >= 2) {
      pushPassive('life-vessel');
    }
  }

  return [...active, ...passive];
};

/** Pick the single highest-priority unseen weapon from a triggered batch, or null if all were already seen. */
export const pickFirstUnseenTriggeredWeapon = (
  triggeredIds: readonly string[],
  seenCoachMarks: ReadonlySet<string>
): string | null => {
  for (const id of triggeredIds) {
    if (!(id in WEAPON_FIRST_TRIGGER_COPY)) continue;
    if (!seenCoachMarks.has(weaponFirstTriggerCoachKey(id))) return id;
  }
  return null;
};
