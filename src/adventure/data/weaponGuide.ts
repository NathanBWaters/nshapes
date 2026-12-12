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
  luck: { label: 'Luck', blurb: 'Has a chance to fire on every match you make.', color: '#B45309' },
  rhythm: { label: 'Rhythm', blurb: 'Pays for how you play: counting matches, keeping pace.', color: '#1D4ED8' },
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
  'blast-powder': { kind: 'luck', tip: 'Triggers automatically when you match! Blasts hit cards next to your match, so matches near the middle of the board blast more cards than matches on the edge.', events: ['blast'] },
  'rainbow-charm': { kind: 'hunt', tip: 'Triggers automatically when you land a Rainbow Match (all 3 different colors).', events: ['rainbow'] },
  'flint-spark': { kind: 'luck', tip: 'Unlike Blast Powder, Fire spreads in chains, carries your match multipliers, and permanently scorches every burned spot with Board-Slot Power.', look: FIRE, events: ['fire'], calls: ['Burn', 'Scorched'] },
  'prismatic-ray': { kind: 'luck', tip: 'Triggers automatically when you match! A laser clears a whole row or column, so a bigger board means a bigger laser.', events: ['laser'] },
  'chaos-shard': { kind: 'luck', tip: 'Triggers automatically when you match! Each bounce can bounce again. Nothing to aim: just keep making matches.', events: ['ricochet'] },
  'war-drum': { kind: 'rhythm', tip: 'Speed is everything. Three quick matches slam the enemy and add temporary Card Power to all current board cards (lost when matched, unlike permanent Board-Slot Power).', events: ['empowered'] },
  'rally-horn': { kind: 'rhythm', tip: 'Triggers automatically on your first match each wave and every 4th match! Landing a Rally with an all-Bolt match adds +8 Rally damage and +20% match damage for the rest of the fight — save big multipliers for those beats.' },
  pinata: {
    kind: 'hunt',
    tip: 'Puts a Sticky Piñata badge on a card. Match it once to crack it, then match it again to burst it open for big bonus damage!',
    look: { icon: 'delapouite/pinata', color: '#DC2626', text: 'A red Piñata badge showing its bonus damage — match it twice to crack it open!' },
    events: ['pinata', 'pinata_break'],
  },
  'amplifier-coil': { kind: 'luck', tip: 'Fires automatically to shock the enemy and double ANY next weapon trigger (including Echo Stone, blasts, lasers, fire, and heals), so pair it beside your heaviest triggers.', events: ['doubled', 'double_ready'] },

  // ── Tricks ────────────────────────────────────────────────────────────────
  magnet: { kind: 'hunt', tip: 'Leaves random Marks on cards at battle start and after each match (up to 5 Marks on a card). Pays for every Mark matched — including Wanted cards from Bounty Poster, Piñatas, Chests, Hot Potatoes, and lifted Curses — and grows off every 3 Marks you match.', look: { icon: 'lorc/archery-target', color: '#DC2626', text: 'A crimson Mark chip in the corner of marked cards (showing ×2 to ×5 when Marks stack).' }, calls: ['Marker', 'Magnet'] },
  'bounty-poster': { kind: 'hunt', tip: 'Marks every card matching the Wanted trait — a match of three Wanted Marks pays three times, and every Wanted card triggers Mark synergies (like Marked Column, Bounty Atlas, and Resonance Wave).', look: { icon: 'delapouite/wanted-reward', color: '#DC2626', text: 'A crimson Wanted Mark chip on matching cards, plus the WANTED chip above the board showing how many remain.' }, calls: ['Bounty'] },
  'mirror-shard': { kind: 'hunt', tip: 'After a match, look at the highlighted spots it just refilled: reusing one deals bonus damage and permanently stamps +1 Board-Slot Power onto that socket.', calls: ['Mirror'] },
  'odd-one-out': { kind: 'hunt', tip: 'Look for three cards that are nearly identical, with just one thing different.', calls: ['Odd one out'] },
  'collectors-album': { kind: 'hunt', tip: 'Every page you stamp hits for bonus base damage, and finishing the final page unleashes a huge payout — save the last stamp for a Rainbow or Surge.', look: { text: 'The album chip above the board shows which pages are filled.' }, calls: ['Album'] },
  snowball: { kind: 'rhythm', tip: 'Starts at 0 and grows with every clean match with no limit — but a mistake resets it back to 0. When unsure, take a second to check rather than guess.', look: { text: 'The snowball chip above the board shows the bonus right now.' }, calls: ['Snowball'] },
  'glass-sword': { kind: 'rhythm', tip: 'Big damage for playing fast and clean (with extra breathing room on 4–5 feature boards). If it shatters, a Rainbow Match, a Parry, or 3 clean matches in a row repairs it.', look: { text: 'The sword chip above the board counts down the seconds you have left.' }, calls: ['Glass Sword'] },
  'devils-bargain': { kind: 'always', tip: 'You start a heart down for a bonus on every match. It gets stronger the more hurt you are, so it loves low-heart fighters.', calls: ["Devil's Bargain"] },
  tightrope: { kind: 'hunt', tip: 'Stay close: your next match should use one of the highlighted spots touching your last match. Stepping off the rope cuts your hit by 30%.', calls: ['Tightrope'] },
  understudy: { kind: 'always', tip: 'Put it directly to the right of your best weapon to copy its stats and rules at the higher of both levels. Does nothing in the first slot.' },

  // ── Board gambles ─────────────────────────────────────────────────────────
  'cursed-idol': { kind: 'gamble', tip: 'A cursed card is locked for 10 seconds. Once lifted, it turns into a Marked reward card (triggering all Mark synergies) — build your biggest match around it for heavy base damage and a multiplier.', look: { icon: 'lorc/cursed-star', color: '#DC2626', text: 'A purple wash and star while locked; once lifted, a crimson ×1.35 Mark chip.' }, calls: ['Curse'] },
  'chain-gang': { kind: 'gamble', tip: 'The two chained cards are Linked together and always part of a real match. Find the third card — matching only one leaves it Sticky on the board.', look: { icon: 'lorc/crossed-chains', color: '#475569', text: 'Chains and Link rings on two cards.' }, calls: ['Chain Gang'] },
  'thorn-bush': { kind: 'gamble', tip: 'A thorn card is on a timer. Drop what you are doing and clear it: the bonus is good and the penalty is a heart.', look: { icon: 'lorc/thorny-vine', color: '#15803D', text: 'A green vine in the corner of a card.' }, calls: ['Thorns'] },
  rust: { kind: 'gamble', tip: 'Old cards get weaker, then the oldest one turns golden. Leave one card alone on purpose and cash it in.', look: { icon: 'delapouite/rusty-sword', color: '#B45309', text: 'A rusty sword with how much damage the card has lost.' } },
  'tar-pit': { kind: 'gamble', tip: 'Cards in the Sticky row take two matches (or a Board Wipe) to clear — blasts and lasers chip them down by 1 hit too. Every match touching the Sticky row pays bonus damage.', look: { icon: 'delapouite/sticky-boot', color: '#1F2937', text: 'A Sticky dashed rim and boot badge showing how many hits the card still needs.' }, calls: ['Tar Pit'] },
  decoy: { kind: 'gamble', tip: 'A secret game: nothing marks a decoy. If two cards look almost the same, one may be a decoy. Match them together.', calls: ['Decoy'] },
  'long-fuse': { kind: 'gamble', tip: 'Wait for the fuse to turn red (its last 5 seconds), then match it. Too early pays nothing, too late leaves a dud.', look: { icon: 'delapouite/time-dynamite', color: '#DC2626', text: 'Dynamite in the corner: grey while it waits, red when it is time.' }, calls: ['Short fuse'] },
  'ice-block': { kind: 'gamble', tip: 'You cannot use the frozen card, so plan around it. After 5 of your matches it thaws into a Holo card: matching thawed cards freezes time for 2s and makes all future matches hit 20% harder.', look: { icon: 'lorc/ice-cube', color: '#0284C7', text: 'A blue wash and an ice cube with the matches left until it thaws.' } },
  'greedy-chest': { kind: 'gamble', tip: 'Puts a Chest Mark on one card that climbs in damage and coins every match you pass it by (counts as a Mark for Mark synergies). Let it grow 3+ matches before cracking it to raise its starting damage and boost all future matches by 20%.', look: { icon: 'delapouite/mimic-chest', color: '#DC2626', text: 'A crimson Chest Mark chip showing the bonus damage stored inside right now.' }, calls: ['Greedy Chest'] },
  'hot-potato': { kind: 'gamble', tip: 'Puts a Hot Potato Mark on one card — counts as a Mark for all Mark synergies and ignites a card when matched. While it is out, mistakes cost +1 extra heart, so do not guess.', look: { icon: 'delapouite/potato', color: '#DC2626', text: 'A crimson Hot Potato Mark chip in the corner; it jumps to a neighbor every 10 seconds.' }, calls: ['Hot Potato'] },
  'twin-seed': { kind: 'gamble', tip: 'Twins can never be in the same match. Match either one and the other pops for free damage.', look: { icon: 'delapouite/gemini', color: '#7C3AED', text: 'The twins sign in the corner of two identical cards.' }, calls: ['Twin'] },
  'fog-lantern': { kind: 'gamble', tip: 'A face-down card shrinks your board for 8 seconds. Remember where it is: it flips up as a bonus card (and Holo at level 3+) for big base damage.', look: { icon: 'lorc/lantern-flame', color: '#B45309', text: 'A lantern on the back of a face-down card.' }, calls: ['The fog lifts'] },

  // ── Board ─────────────────────────────────────────────────────────────────
  'field-stone': { kind: 'always', tip: 'More cards on the board from the first second means more matches to spot, bigger lasers, and stronger big-board builds.' },
  'growth-seed': { kind: 'luck', tip: 'Chain 3 all-Circle matches in a row to boost its board-growth chance by +10% (up to +30%); every growth also adds +2 Card Power to every card on the board.', events: ['grow'], calls: ['Bloom'] },
  'clarity-lens': { kind: 'rhythm', tip: 'Makes one card trait (and up to two at level 3+) match across every card so matches jump right off the screen, while temporarily dropping the board’s trait bonus by ÷4 per simplified trait.', events: ['simplified'] },
  'wild-card': { kind: 'hunt', tip: 'A Wild Card makes a match with ANY two other cards, arrives Holo, and adds +2 temporary Card Power to every card on the board when matched.', look: { icon: 'delapouite/card-joker', color: '#7C3AED', text: 'A joker in place of the shapes.' } },

  // ── Hearts, Overshields & Graces ──────────────────────────────────────────
  'mending-charm': { kind: 'luck', tip: 'Triggers automatically when you match: heals a lost heart, or grants an Overshield (blocks your next heart loss) when your hearts are already full.', events: ['heal'] },
  'life-vessel': { kind: 'luck', tip: 'Adds extra max hearts and has a steady chance per match to heal 1 heart — stay at full hearts to grow even more max hearts.', events: ['heal'] },
  'life-link': { kind: 'rhythm', tip: 'Adds max hearts and a free Overshield every wave. Stay at full hearts to blast 2 cards every 4th match, or let a lost heart blast 4 cards right back.' },
  'soul-harvest': { kind: 'luck', tip: 'Destroying extra cards (blasts, fire, lasers, ricochets) can heal you, and every heal hits the foe back — even when your hearts are full.' },
  'revenge-linker': { kind: 'rhythm', tip: 'Links 2 cards and hits every 4th match or whenever you defuse a trap. If you lose a heart, it blasts a card (and its links) and links 2 more cards.', look: LINK },
  'second-chance': { kind: 'always', tip: 'Gives extra starting Graces and turns every Grace you hold into extra match damage — spend Graces to save slips, or hoard them for big hits.', events: ['grace'] },
  'fortune-token': { kind: 'luck', tip: 'Chain 3 Rainbow Matches (all different colors) in a row to boost its Grace chance by +10% (up to +40%), plus +1 Grace at the start of every wave.' },
  'grace-conduit': { kind: 'reaction', tip: 'Fires a row laser every 3rd match while you hold a Grace, and turns near-miss Grace saves into laser counter-punches.' },
  'chaos-conduit': { kind: 'luck', tip: 'Blasts can earn you fresh Graces, and whenever a Grace saves you it triggers a 2×2 blast right back.' },

  // ── Hints & coins ─────────────────────────────────────────────────────────
  'seeker-lens': { kind: 'luck', tip: 'Hoard your unspent hints! Every hint you keep in reserve adds flat match damage before multipliers.', events: ['hint'] },
  'crystal-orb': { kind: 'always', tip: 'Fills extra hint slots at fight start, and tapping a hint freezes both the clock and the enemy for breathing room.' },
  'fortunes-favor': { kind: 'luck', tip: 'Boosts every coin source, drops bonus coins on matches, and turns a card Gold every 3rd match to fuel Camp upgrades and Summit shops.', events: ['coins'] },
  'fortunes-blessing': { kind: 'hunt', tip: 'Turns a card Gold each wave and every 4th match, pays extra coins on Gold, Power, and Holo cards, and turns coin gains into fresh hints.' },

  // ── Time & evolutions ─────────────────────────────────────────────────────
  'chrono-shard': { kind: 'always', tip: 'Adds extra seconds on the clock and slows time down right from the start. On untimed move-limited levels, clock slow turns directly into bonus base match damage.' },
  'time-drop': { kind: 'luck', tip: 'Each drop adds seconds to the clock (up to your starting time), or charges your evolutions and boosts match damage on untimed levels.', events: ['time_gain'] },
  'temporal-rift': { kind: 'luck', tip: 'Time gains can trigger an Echo Match with full on-match effects. Best beside another time weapon.' },
  'catalyst-prism': { kind: 'hunt', tip: 'Rainbow Matches (all different colors) deal heavy bonus damage, turn a card Holo, advance your active evolutions, and boost all future matches.', calls: ['Prism', 'Prism Shine'] },
  'encore-mask': { kind: 'reaction', tip: 'Whenever an evolution powers up again or a 1-shot finishes, it fires a blast, replays its opening effect, boosts your next match by ×1.3, and makes all future matches hit harder.', calls: ['Curtain Call', 'Encore'] },

  // ── Echoes & links ────────────────────────────────────────────────────────
  'echo-stone': { kind: 'luck', tip: 'An Echo Match is any auto-matched group — it triggers every on-match weapon, evolution, and scaling rule just like a manual match.', events: ['echo'] },
  'chain-reaction': { kind: 'luck', tip: 'Echo Matches can chain in pairs. Best beside another Echo weapon or Axolotl.' },
  'cascade-core': { kind: 'luck', tip: 'Every Echo Match (including Axolotl’s Big Scoop) can ignite a card. Best beside another Echo weapon.', look: FIRE },
  connector: { kind: 'luck', tip: 'Links matched spots so blasts, burns, and lasers clear both, and keeps your links between waves at level 3+.', look: LINK, events: ['link', 'link_burst'] },
  'web-weaver': { kind: 'always', tip: 'Starts every wave pre-wired with links for immediate turn-one chain bursts.', look: LINK },
  'neural-network': { kind: 'luck', tip: 'Every new link can branch into a chain of linked cards for big board clears and extra damage on break.', look: LINK },
  'echo-chamber': { kind: 'reaction', tip: 'Every card destroyed through a link adds generous time back onto the clock.', look: LINK },
};

const UNKNOWN: WeaponGuide = { kind: 'always', tip: '' };

export const hasWeaponGuide = (id: string): boolean => Object.prototype.hasOwnProperty.call(WEAPON_GUIDE, id);
/** The guide row of a weapon. Never throws: a weapon with no row gets an empty one (and fails the test). */
export const weaponGuide = (id: string): WeaponGuide =>
  Object.prototype.hasOwnProperty.call(WEAPON_GUIDE, id) ? WEAPON_GUIDE[id] : UNKNOWN;

/** Which held weapon an event with no rule behind it belongs to (callouts first, then event kinds). */
export const ownerOfEvent = (type: RunEventType, text: string | undefined, held: readonly string[]): string | null => {
  if (text) for (const id of held) if (weaponGuide(id).calls?.some(c => text.startsWith(c))) return id;
  for (const id of held) if (weaponGuide(id).events?.includes(type)) return id;
  return null;
};
