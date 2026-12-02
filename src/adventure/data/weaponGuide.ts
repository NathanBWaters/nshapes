/**
 * The weapon guide: what a player needs to know about a weapon beyond its
 * numbers. ONE table, read everywhere a weapon is explained:
 *
 *   before a fight   LevelPreview → WeaponExplainer
 *   after a fight    FightReplay  → WeaponExplainer, with what it did
 *   during a fight   the band (src/audio) asks who caused an event
 *
 * A weapon's "what it does" text and numbers are NOT here: they come from the
 * weapon itself (`description`, built from its current numbers), so they can
 * never drift. This table adds what numbers can't say: when it works, what to
 * look for on a card, how to play it, and how to recognise it in a fight log.
 *
 * ADDING A WEAPON: add a row. __tests__/weaponGuide.test.ts fails for any
 * Armory weapon without one (and for a row that points at no weapon).
 */
import type { IconName } from '@/components/Icon';
import type { RunEventType } from '../types';

/** When a weapon works, in one word the player can sort weapons by */
export type WeaponKind = 'always' | 'luck' | 'rhythm' | 'hunt' | 'gamble' | 'reaction';

export const WEAPON_KINDS: Record<WeaponKind, { label: string; blurb: string; color: string }> = {
  always: { label: 'Always on', blurb: 'Works from the first second. Nothing to do.', color: '#0F766E' },
  luck: { label: 'Luck', blurb: 'Has a chance to fire on every Set you make.', color: '#B45309' },
  rhythm: { label: 'Rhythm', blurb: 'Pays for how you play: counting Sets, keeping pace.', color: '#1D4ED8' },
  hunt: { label: 'Hunt', blurb: 'Gives you something to look for on the board.', color: '#7C3AED' },
  gamble: { label: 'Gamble', blurb: 'Makes your board harder. Pull it off and it pays the most.', color: '#BE123C' },
  reaction: { label: 'Reaction', blurb: 'Wakes up when something else happens.', color: '#475569' },
};

export interface WeaponGuide {
  kind: WeaponKind;
  /** How to get the most out of it: one or two plain sentences */
  tip: string;
  /** What to look for: a card marker (icon as drawn on the card) or a place on screen */
  look?: { icon?: IconName; color?: string; text: string };
  /** Fight events with no rule behind them that this weapon is the cause of (a blast, a heal…) */
  events?: RunEventType[];
  /** Callout texts that mean this weapon paid out (trick weapons announce themselves by name) */
  calls?: string[];
}

const FIRE = { icon: 'lorc/campfire', color: '#EF4444', text: 'Flames erupt across ignited cards, burning them away in a rapid cascade.' } as const;
const LINK = { icon: 'lorc/linked-rings', color: '#383838', text: 'Rings in the corner of two cards: destroy one and the other goes too.' } as const;

export const WEAPON_GUIDE: Record<string, WeaponGuide> = {
  // ── Damage ────────────────────────────────────────────────────────────────
  'blast-powder': { kind: 'luck', tip: 'Triggers automatically when you match! Blasts hit cards next to your Set, so Sets near the middle of the board blast more cards than Sets on the edge.', events: ['blast'] },
  'rainbow-charm': { kind: 'hunt', tip: 'Triggers automatically when you match three cards with nothing in common (all different shapes, colors, and numbers). Pairs brilliantly with Clarity Lens.', events: ['rainbow'] },
  'flint-spark': { kind: 'luck', tip: 'Triggers automatically when you match! Ignited cards burn immediately carrying your Set multipliers and can jump to neighbors in a rapid cascade.', look: FIRE, events: ['fire'], calls: ['Burn'] },
  'prismatic-ray': { kind: 'luck', tip: 'Triggers automatically when you match! A laser clears a whole row or column, so a bigger board means a bigger laser.', events: ['laser'] },
  'chaos-shard': { kind: 'luck', tip: 'Triggers automatically when you match! Each bounce can bounce again. Nothing to aim: just keep making Sets.', events: ['ricochet'] },
  'war-drum': { kind: 'rhythm', tip: 'Speed is everything. Three quick Sets slam the enemy and add temporary card power to all current board cards (lost when matched, unlike permanent board-slot power).', events: ['empowered'] },
  'rally-horn': { kind: 'rhythm', tip: 'Triggers automatically on your first Set each wave and every 4th Set! Triggering Rally with an all-Bolt Set permanently adds +8 Rally damage for the fight — save big multipliers for those beats.' },
  pinata: {
    kind: 'hunt',
    tip: 'Puts a Sticky Piñata Mark on a card at wave start and on Sets! Piñatas count as both Marked and Sticky — match twice (or shatter with a Board Wipe) to burst open for big multiplied damage.',
    look: { icon: 'delapouite/pinata', color: '#DC2626', text: 'A crimson Piñata Mark chip with its bonus damage, plus a Sticky dashed rim and boot badge until cracked.' },
    events: ['pinata', 'pinata_break'],
  },
  'amplifier-coil': { kind: 'luck', tip: 'Fires automatically to shock the enemy and double whatever weapon triggers next, so pair it beside your heaviest triggers.', events: ['doubled', 'double_ready'] },

  // ── Tricks ────────────────────────────────────────────────────────────────
  magnet: { kind: 'hunt', tip: 'Always puts a Magnet Mark on one card; the Mark moves after you match it. Magnet, Wanted cards, Piñatas, Chests, Hot Potatoes, and lifted Curses all count as Marks for Mark synergies.', look: { icon: 'lorc/magnet', color: '#DC2626', text: 'A crimson Magnet Mark chip in the corner of one card.' }, calls: ['Magnet'] },
  'bounty-poster': { kind: 'hunt', tip: 'Marks every card matching the Wanted feature — a Set of three Wanted Marks pays three times, and every Wanted card triggers Mark synergies (like Marked Column, Bounty Atlas, and Resonance Wave).', look: { icon: 'delapouite/wanted-reward', color: '#DC2626', text: 'A crimson Wanted Mark chip on matching cards, plus the WANTED chip above the board showing how many remain.' }, calls: ['Bounty'] },
  'mirror-shard': { kind: 'hunt', tip: 'After a Set, look at the highlighted spots it just refilled: your next Set should use one of them.', calls: ['Mirror'] },
  'odd-one-out': { kind: 'hunt', tip: 'Look for three cards that are nearly identical, with just one thing different.', calls: ['Odd one out'] },
  'collectors-album': { kind: 'hunt', tip: 'Every page you stamp hits for bonus base damage, and finishing the final page unleashes a huge payout and a Holo card — save the last stamp for a Rainbow or Surge.', look: { text: 'The album chip above the board shows which pages are filled.' }, calls: ['Album'] },
  snowball: { kind: 'rhythm', tip: 'It grows with every clean Set and a mistake halves it. When unsure, take a second to check rather than guess.', look: { text: 'The snowball chip above the board shows the bonus right now.' }, calls: ['Snowball'] },
  'glass-sword': { kind: 'rhythm', tip: 'Big damage for playing fast and clean (with extra breathing room on 4-5 traits). If it shatters, a Rainbow Set, a Parry, or 3 clean Sets in a row reforges it.', look: { text: 'The sword chip above the board counts down the seconds you have left.' }, calls: ['Glass Sword'] },
  'devils-bargain': { kind: 'always', tip: 'You start a heart down for a bonus on every Set. It gets stronger the more hurt you are, so it loves low-heart fighters.', calls: ["Devil's Bargain"] },
  tightrope: { kind: 'hunt', tip: 'Stay close: your next Set should use one of the highlighted spots touching your last Set. Stepping off the rope weakens your hit to ×0.7.', calls: ['Tightrope'] },
  understudy: { kind: 'always', tip: 'Put it directly to the right of your best weapon to copy its stats and rules at the higher of both levels. Does nothing in the first slot.' },

  // ── Board gambles ─────────────────────────────────────────────────────────
  'cursed-idol': { kind: 'gamble', tip: 'A cursed card is locked for 10 seconds. Once lifted, it turns into a Marked reward card (triggering all Mark synergies) — build your biggest Set around it for heavy base damage and a multiplier.', look: { icon: 'lorc/cursed-star', color: '#DC2626', text: 'A purple wash and star while locked; once lifted, a crimson ×2 Mark chip.' }, calls: ['Curse'] },
  'chain-gang': { kind: 'gamble', tip: 'The two chained cards are always part of a real Set. Find the third card. Matching only one of them leaves it Sticky on the board.', look: { icon: 'lorc/crossed-chains', color: '#475569', text: 'Chains in the corner of two cards.' }, calls: ['Chain Gang'] },
  'thorn-bush': { kind: 'gamble', tip: 'A thorn card is on a timer. Drop what you are doing and clear it: the bonus is good and the penalty is a heart.', look: { icon: 'lorc/thorny-vine', color: '#15803D', text: 'A green vine in the corner of a card.' }, calls: ['Thorns'] },
  rust: { kind: 'gamble', tip: 'Old cards get weaker, then the oldest one turns golden. Leave one card alone on purpose and cash it in.', look: { icon: 'delapouite/rusty-sword', color: '#B45309', text: 'A rusty sword with how much damage the card has lost.' } },
  'tar-pit': { kind: 'gamble', tip: 'Cards in the Sticky row take two matches (or a Board Wipe) to clear — blasts and lasers chip them down by 1 hit too. Every Set touching the Sticky row pays bonus damage.', look: { icon: 'delapouite/sticky-boot', color: '#1F2937', text: 'A Sticky dashed rim and boot badge showing how many hits the card still needs.' }, calls: ['Tar Pit'] },
  decoy: { kind: 'gamble', tip: 'A secret game: nothing marks a decoy. If two cards look almost the same, one may be a decoy. Match them together.', calls: ['Decoy'] },
  'long-fuse': { kind: 'gamble', tip: 'Wait for the fuse to turn red (its last 5 seconds), then match it. Too early pays nothing, too late leaves a dud.', look: { icon: 'delapouite/time-dynamite', color: '#DC2626', text: 'Dynamite in the corner: grey while it waits, red when it is time.' }, calls: ['Short fuse'] },
  'ice-block': { kind: 'gamble', tip: 'You cannot use the frozen card, so plan around it. After 7 of your Sets it thaws as a Holo card: match it for one of the biggest single bonuses in the game.', look: { icon: 'lorc/ice-cube', color: '#0284C7', text: 'A blue wash and an ice cube with the Sets left until it thaws.' } },
  'greedy-chest': { kind: 'gamble', tip: 'Puts a Chest Mark on one card that climbs every Set you pass it by — counts as a Mark for all Mark synergies. Let it fatten up for a huge cash-in, but open it before a mistake resets it.', look: { icon: 'delapouite/mimic-chest', color: '#DC2626', text: 'A crimson Chest Mark chip showing the bonus damage stored inside right now.' }, calls: ['Greedy Chest'] },
  'hot-potato': { kind: 'gamble', tip: 'Puts a Hot Potato Mark on one card — counts as a Mark for all Mark synergies and ignites a card when matched. While it is out, mistakes cost +1 extra heart, so do not guess.', look: { icon: 'delapouite/potato', color: '#DC2626', text: 'A crimson Hot Potato Mark chip in the corner; it jumps to a neighbor every 10 seconds.' }, calls: ['Hot Potato'] },
  'twin-seed': { kind: 'gamble', tip: 'Twins can never be in the same Set. Match either one and the other pops for free damage.', look: { icon: 'delapouite/gemini', color: '#7C3AED', text: 'The twins sign in the corner of two identical cards.' }, calls: ['Twin'] },
  'fog-lantern': { kind: 'gamble', tip: 'A face-down card shrinks your board for 8 seconds. Remember where it is: it flips up as a Power Card (and Holo at Lv 3+) for big base damage.', look: { icon: 'lorc/lantern-flame', color: '#B45309', text: 'A lantern on the back of a face-down card.' }, calls: ['The fog lifts'] },

  // ── Board ─────────────────────────────────────────────────────────────────
  'field-stone': { kind: 'always', tip: 'More cards on the board from the first second means more Sets to spot, bigger lasers, and stronger big-board builds.' },
  'growth-seed': { kind: 'luck', tip: 'Each growth adds +2 temporary card power to every card currently on the board, and keeps buffing current cards even at max board size.', events: ['grow'], calls: ['Bloom'] },
  'clarity-lens': { kind: 'rhythm', tip: 'Pure board clarity: makes one card feature (shape, color, or number — and up to two at Lv 3+) match across every card so Sets jump right off the screen.', events: ['simplified'] },
  'wild-card': { kind: 'hunt', tip: 'A wild card makes a Set with ANY two other cards, counts as Holo, and adds temporary card power to current board cards when matched.', look: { icon: 'delapouite/card-joker', color: '#7C3AED', text: 'A joker in place of the shapes.' } },

  // ── Hearts & graces ───────────────────────────────────────────────────────
  'mending-charm': { kind: 'luck', tip: 'Triggers automatically when you match: heals a lost Heart, or grants a Shield that blocks your next mistake when your Hearts are full.', events: ['heal'] },
  'life-vessel': { kind: 'always', tip: 'Pure HP tank: stacks extra max hearts and heals at the start of every wave so you can weather long multi-wave gauntlets.' },
  'life-link': { kind: 'rhythm', tip: 'Starts every wave with a mistake shield, and every 4th Set at full hearts blasts the board. If you do lose a heart, it blasts back and blasts can heal you.' },
  'soul-harvest': { kind: 'luck', tip: 'Destroying extra cards (blasts, fire, lasers, ricochets) can heal you, and every heal hits the foe back — even at full hearts.' },
  'revenge-linker': { kind: 'rhythm', tip: 'Wires a Tripwire link every 4th Set and on trap defuses, and detonates linked cards while weaving more if you take a hit.', look: LINK },
  'second-chance': { kind: 'always', tip: 'Safety Cushion: stacks extra starting graces and can refund a spent grace so near-misses keep you safely in the fight.', events: ['grace'] },
  'fortune-token': { kind: 'luck', tip: 'Grace Generator: earns graces on Sets and tops you up at the start of every wave for steady, fearless play.' },
  'grace-conduit': { kind: 'reaction', tip: 'Defensive Retaliator: turns near-miss grace saves into high-chance row or column laser counter-punches.' },
  'chaos-conduit': { kind: 'luck', tip: 'Blast-to-Grace Bridge: explosions mint new graces, and spending a grace detonates a 2×2 blast right back.' },

  // ── Hints, coins & XP ─────────────────────────────────────────────────────
  'seeker-lens': { kind: 'luck', tip: 'Hint Hoarder: hoard your unspent hints! Every hint you keep in reserve adds flat Set damage before multipliers.', events: ['hint'] },
  'crystal-orb': { kind: 'always', tip: 'Active Hint Bank: fills extra hint slots at fight start, and tapping a hint freezes both the clock and foe for tactical breathing room.' },
  'oracle-eye': { kind: 'hunt', tip: 'Idle Radar: points out a card after 4 quiet seconds and refunds clock time whenever you finish a hinted Set.' },
  'mystic-sight': { kind: 'rhythm', tip: '2-Card Precision Sniper: auto-hints reveal 2 cards at once, hinted Sets snipe for big base damage, and every 3rd hinted Set primes a ×1.25 next Set.' },
  'fortunes-favor': { kind: 'luck', tip: 'Shop & Coin Magnate: boosts every coin source and drops steady windfalls for intermission shops and Camp upgrades.', events: ['coins'] },
  'fortunes-blessing': { kind: 'hunt', tip: 'Gilded Alchemist: gilds a card each wave, doubles gold-card coin payouts, and turns bonus cards and coins into fresh hints.' },
  'scholars-tome': { kind: 'luck', tip: 'Rapid Level-Up Engine: accelerates XP gains and unlocks an extra pick choice at Lv 3+ so you draft your mid-fight build faster.' },
  'wisdom-chain': { kind: 'rhythm', tip: 'Dividend Loop: boosts coins, surges XP every 5th Set, turns XP into coins, and charges every wave opener with a Set multiplier.' },

  // ── Time & evolutions ─────────────────────────────────────────────────────
  'chrono-shard': { kind: 'always', tip: 'Adds extra seconds on the clock and slows time down right from the start. Does nothing on levels that count moves instead.' },
  'time-drop': { kind: 'luck', tip: 'Each drop adds seconds. A fight can gain at most as much time as it started with.', events: ['time_gain'] },
  'temporal-rift': { kind: 'luck', tip: 'Time gains can trigger an Echo Set with full on-match effects. Best beside another time weapon.' },
  'catalyst-prism': { kind: 'hunt', tip: 'All-different Sets (every shape, color, and number different) deal heavy base damage, turn a card Holo, and extend active evolutions.', calls: ['Prism', 'Prism Shine'] },
  'encore-mask': { kind: 'reaction', tip: 'Extends every equipped weapon’s evolutions, adds flat base damage while evolved, and ends each evolution with an Encore blast, an opening replay, and a ×1.3 next Set.', calls: ['Curtain Call', 'Encore'] },

  // ── Echoes & links ────────────────────────────────────────────────────────
  'echo-stone': { kind: 'luck', tip: 'An Echo Set is any auto-matched Set — it triggers every on-match weapon, evolution, and scaling rule just like a manual Set.', events: ['echo'] },
  'chain-reaction': { kind: 'luck', tip: 'Echo Sets can chain in pairs. Best beside another Echo weapon or Axolotl.' },
  'cascade-core': { kind: 'luck', tip: 'Every Echo Set (including Axolotl’s Big Scoop) can ignite a card. Best beside another Echo weapon.', look: FIRE },
  connector: { kind: 'luck', tip: 'Active Weaver: links matched spots so blasts, burns, and lasers clear both, and preserves your web between waves at Lv 3+.', look: LINK, events: ['link', 'link_burst'] },
  'web-weaver': { kind: 'always', tip: 'Opening Web: starts every wave pre-wired with links for immediate turn-one chain bursts.', look: LINK },
  'neural-network': { kind: 'luck', tip: 'Branching Mesh: every new link can fork into a chain of linked cards for exponential board clears.', look: LINK },
  'echo-chamber': { kind: 'reaction', tip: 'Chrono-Link Conduit: every card destroyed through a link adds generous time back onto the clock.', look: LINK },
};

const UNKNOWN: WeaponGuide = { kind: 'always', tip: '' };

export const hasWeaponGuide = (id: string): boolean => id in WEAPON_GUIDE;
/** The guide row of a weapon. Never throws: a weapon with no row gets an empty one (and fails the test). */
export const weaponGuide = (id: string): WeaponGuide => WEAPON_GUIDE[id] ?? UNKNOWN;

/** Which held weapon an event with no rule behind it belongs to (callouts first, then event kinds). */
export const ownerOfEvent = (type: RunEventType, text: string | undefined, held: readonly string[]): string | null => {
  if (text) for (const id of held) if (WEAPON_GUIDE[id]?.calls?.some(c => text.startsWith(c))) return id;
  for (const id of held) if (WEAPON_GUIDE[id]?.events?.includes(type)) return id;
  return null;
};
