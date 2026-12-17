/**
 * Mechanic registry — every level introduces one of these (fighter mechanics
 * via fighter-trial side branches). Drives intro cards, field guide & coach marks.
 */
import type { Color, Shading, Shape } from '@/types';
import type { IconName } from '@/components/Icon';
import type { MechanicDef, MechanicKind } from '../types';
import { PARRY_RULES } from './parry';
import { PASSIVE_TUNING } from './passives';

const PT = PASSIVE_TUNING;
const fmtSec = (ms: number): string => `${Math.round(ms / 100) / 10}s`;
const fmtSecWord = (ms: number): string => `${Math.round(ms / 100) / 10} seconds`;
const fmtMult = (m: number): string => `×${m.toFixed(2)}`;
const fmtLessPct = (m: number): number => Math.round((1 - m) * 100);
const FOX_WIN_S = fmtSecWord(PT.combo['combo.windowMs']);
const FOX_WIN_SHORT = fmtSec(PT.combo['combo.windowMs']);
const FOX_STEP = PT.combo['combo.perStep'];
const FOX_MAX = PT.combo['combo.max'] * FOX_STEP;
const FOX_HS_DMG = PT.hot_streak['hotStreak.damage'];
const FOX_HS_MULT = fmtMult(PT.hot_streak['hotStreak.multiplier']);
const PENGUIN_PAT_S = fmtSecWord(PT.patience['patience.windowMs']);
const PENGUIN_PAT_SHORT = fmtSec(PT.patience['patience.windowMs']);
const PENGUIN_PAT_DMG = PT.patience['patience.damage'];
const PENGUIN_FREEZE_S = fmtSecWord(PT.deep_freeze['deepFreeze.ms']);
const PENGUIN_FREEZE_SHORT = fmtSec(PT.deep_freeze['deepFreeze.ms']);
const CAIRN_START = PT.living_monument['cairn.startDamage'];
const CAIRN_STEP = PT.living_monument['cairn.stepDamage'];
const CAIRN_LESS = fmtLessPct(PT.living_monument['cairn.unanchoredMult']);
const EMBER_S = fmtSec(PT.crucible_blaze['ember.durationMs']);
const EMBER_START = PT.crucible_blaze['ember.startDamage'];
const EMBER_STEP = PT.crucible_blaze['ember.stepDamage'];
const EMBER_LESS = fmtLessPct(PT.crucible_blaze['ember.coldBiteMult']);
const EMBER_COLD = fmtMult(PT.crucible_blaze['ember.coldBiteMult']);
const PIG_LESS = fmtLessPct(PT.chromatic_ladder['ladder.repeatMult']);
const RACCOON_EVERY = PT.counterfeit_stamp['contraband.stampEvery'];
const RACCOON_FLAT = PT.counterfeit_stamp['contraband.flat'];
const RACCOON_MULT = fmtMult(PT.counterfeit_stamp['contraband.mult']);
const RACCOON_HONEST = fmtMult(PT.counterfeit_stamp['contraband.honestMult']);
const RACCOON_LESS = fmtLessPct(PT.counterfeit_stamp['contraband.honestMult']);
const CAPY_S = fmtSec(PT.voltaic_storm['storm.durationMs']);
const CAPY_CALM = fmtMult(PT.voltaic_storm['storm.calmMult']);
const CAPY_LESS = fmtLessPct(PT.voltaic_storm['storm.calmMult']);
const SLOTH_COIL_S = fmtSec(PT.coiled_ambush['viper.coilChargeMs']);
const SLOTH_CHAIN_S = fmtSec(PT.coiled_ambush['viper.chainWindowMs']);
const SLOTH_CHAIN_WORD = fmtSecWord(PT.coiled_ambush['viper.chainWindowMs']);
const HARE_MIN_S = fmtSec(PT.four_four_pocket['beat.minMs']);
const HARE_MAX_S = fmtSec(PT.four_four_pocket['beat.maxMs']);
const HARE_FLAT = PT.four_four_pocket['beat.flatPerStack'];
const HARE_PCT = Math.round(PT.four_four_pocket['beat.multPerStack'] * 100);
const HARE_MAX_STACKS = PT.four_four_pocket['beat.maxStacks'];
const HARE_MAX_FLAT = HARE_FLAT * HARE_MAX_STACKS;
const HARE_MAX_MULT = fmtMult(1 + PT.four_four_pocket['beat.multPerStack'] * HARE_MAX_STACKS);
const HARE_OFF_MULT = fmtMult(PT.four_four_pocket['beat.offBeatMult']);
const HARE_OFF_LESS = fmtLessPct(PT.four_four_pocket['beat.offBeatMult']);

const SH_MAP: Record<string, Shape> = { d: 'diamond', o: 'oval', s: 'squiggle' };
const CL_MAP: Record<string, Color> = { r: 'red', g: 'green', p: 'purple' };
const SD_MAP: Record<string, Shading> = { s: 'solid', t: 'striped', o: 'open' };
const c = (code: string) => ({
  shape: SH_MAP[code[0]],
  color: CL_MAP[code[1]],
  number: Number(code[2]) as 1 | 2 | 3,
  shading: SD_MAP[code[3]],
});

type MechExtra = Partial<Omit<MechanicDef, 'kind' | 'title' | 'icon' | 'tagline' | 'body'>>;
type MechRow = readonly [
  key: string,
  kind: MechanicKind,
  title: string,
  icon: IconName,
  tagline: string,
  body: string[],
  extra?: MechExtra,
];

const MECH_ROWS: readonly MechRow[] = [
  ["set_rule", "rule", "How to Match", "lorc/crossed-swords",
    "Pick 3 cards where Shape and Color are each all the same, or all different.",
    ["Pick 3 cards and check Shape, then Color: each must be all the same or all different.", "All different shapes = Geo Match. All different colors = Rainbow Match. Both different = All Unique Match!", "Never 2 alike and 1 odd (2 orange + 1 blue is not a match). Every match deals damage straight to the enemy!"],
    {
      fightTips: [
      { title: "Your enemy", text: "This is Scout Bloop. Every match deals 6 damage to its health bar.", anchor: "top" },
      { title: "Check Shape, then Color", text: "Geo Match (all different shapes), Rainbow Match (all different colors), or All Unique Match (both different) — never 2 alike and 1 odd.", anchor: "bottom" },
      { title: "No pressure", text: "You cannot lose this battle. Take your time and enjoy every match!", anchor: "top" },
    ],
      demo: { type: "set", attributes: ["shape", "color"], valid: true, caption: "All orange, and three different shapes: a Geo Match!", cards: [c("dr1s"), c("or1s"), c("sr1s")] },
      lessons: [
      { title: "Check Shape, then Color", body: ["Every card starts with two traits: a Shape (triangle, circle, bolt) and a Color (orange, blue, pink).", "Check Shape by itself, then Color by itself."], demo: { type: "set", attributes: ["shape", "color"], valid: true, caption: "Three different shapes, three different colors: an All Unique Match!", cards: [c("dr1s"), c("og1s"), c("sp1s")] } },
      { title: "All the same, or all different", body: ["Here all 3 are orange (all the same) and the shapes are a triangle, a circle, and a bolt (all different).", "Both Shape and Color pass, making a Geo Match that deals damage!"], demo: { type: "set", attributes: ["shape", "color"], valid: true, caption: "All orange, and three different shapes: Geo Match", cards: [c("dr1s"), c("or1s"), c("sr1s")] } },
      { title: "Never two alike and one odd", body: ["If 2 cards match on a trait and the 3rd does not, it is not a match.", "Here 2 are orange and 1 is blue. The shapes are fine, but Color breaks it."], demo: { type: "set", attributes: ["shape", "color"], valid: false, caption: "2 orange + 1 blue: color breaks it", cards: [c("dr1s"), c("or1s"), c("sg1s")] } },
    ],
      quiz: [{ attributes: ["shape", "color"], cards: [{ shape: "oval", color: "green", number: 1, shading: "solid" }, { shape: "oval", color: "red", number: 1, shading: "solid" }, { shape: "oval", color: "purple", number: 1, shading: "solid" }], explain: "Shape is all the same (circles) and Color is all different — a Rainbow Match! Both pass!" }, { attributes: ["shape", "color"], cards: [{ shape: "diamond", color: "purple", number: 1, shading: "solid" }, { shape: "diamond", color: "green", number: 1, shading: "solid" }, { shape: "squiggle", color: "purple", number: 1, shading: "solid" }], explain: "Two triangles and one bolt: Shape fails. Two pink and one blue: Color fails too." }, { attributes: ["shape", "color"], cards: [{ shape: "squiggle", color: "red", number: 1, shading: "solid" }, { shape: "diamond", color: "green", number: 1, shading: "solid" }, { shape: "oval", color: "purple", number: 1, shading: "solid" }], explain: "All different shapes and all different colors — an All Unique Match! Both pass!" }],
    }],
  ["hearts", "feature", "Hearts", "lorc/shining-heart",
    "You have 3 hearts — wrong matches cost 1!",
    ["Your 3 Hearts refill to full before every fight. A wrong match costs 1 Heart, and running out ends the attempt.", "Your Blast Powder and Snowball trigger automatically when you match — play cleanly to grow Snowball and earn bonus Challenge Stars!"],
    {
      fightTips: [
      { title: "Hearts, Blast Powder & Snowball", text: "You start with 3 Hearts (they refill every battle). Blast Powder and Snowball trigger automatically when you match.", anchor: "top" },
      { title: "All-Orange & Clean Streaks", text: "Make 2 all-orange matches and 4 clean matches in a row to grow Snowball and earn extra stars.", anchor: "bottom" },
    ],
      demo: { type: "set", attributes: ["shape", "color"], valid: false, caption: "2 orange + 1 blue: not a match (−1 Heart)", cards: [c("dr1s"), c("or1s"), c("sg1s")] },
      enables: "hearts",
      coach: "2 alike + 1 odd breaks it. Wrong matches now cost 1 Heart!",
    }],
  ["all_different", "rule", "All Unique Match", "delapouite/sparkles",
    "Every active trait different — a bold high-skill match!",
    ["When every active trait on your 3 cards is all different (triangle, circle, bolt in orange, blue, pink), you score an All Unique Match!", "Make 2 All Unique Matches in this fight to complete an Optional Challenge!"],
    {
      fightTips: [
      { title: "All Unique Matches", text: "Pick 3 cards with 3 different shapes AND 3 different colors — make 2 All Unique Matches for an extra Star!", anchor: "bottom" },
    ],
      demo: { type: "set", attributes: ["shape", "color"], valid: true, caption: "Three different shapes, three different colors: All Unique Match!", cards: [c("dr1s"), c("og1s"), c("sp1s")] },
      coach: "All Unique Match: 3 different shapes AND 3 different colors!",
    }],
  ["attr_number", "rule", "New Trait: Number", "lorc/cycle",
    "Cards now show 1, 2, or 3 shapes — all different numbers make an Ascending Match!",
    ["Cards now have 3 traits: Color, Shape, and Number (1, 2, or 3 shapes per card). The board also grows to 12 cards so there are plenty of matches!", "For all three traits, your 3 cards must be all the same or all different. Three cards with 1, 2, and 3 shapes make an Ascending Match!", "Make 2 Ascending Matches (1-2-3) to earn an extra Star!"],
    {
      fightTips: [
      { title: "Check all 3 traits", text: "Color, Shape, and Number must each be all the same or all different. Make 2 Ascending Matches (1-2-3) for an extra Star!", anchor: "bottom" },
    ],
      demo: { type: "set", attributes: ["shape", "color", "number"], valid: true, caption: "All circles, all different colors, and 1-2-3: Ascending & Rainbow Match!", cards: [c("or1s"), c("og2s"), c("op3s")] },
      coach: "Check Color, Shape & Number: all same, or 1-2-3 Ascending!",
      quiz: [{ attributes: ["shape", "color", "number"], cards: [{ shape: "diamond", color: "red", number: 2, shading: "solid" }, { shape: "diamond", color: "purple", number: 2, shading: "solid" }, { shape: "diamond", color: "green", number: 3, shading: "solid" }], explain: "Shape and Color pass, but the numbers are 2, 2, and 3. Two alike and one odd breaks the match." }, { attributes: ["shape", "color", "number"], cards: [{ shape: "squiggle", color: "purple", number: 1, shading: "solid" }, { shape: "squiggle", color: "purple", number: 2, shading: "solid" }, { shape: "squiggle", color: "purple", number: 3, shading: "solid" }], explain: "Same shape, same color, and 1, 2, 3 are all different — an Ascending Match! All three traits pass!" }],
    }],
  ["big_hits", "feature", "Big Hits", "lorc/fist",
    "Combine your fighter ability and weapons to land a huge hit.",
    ["Stack your fighter ability with your Weapon Belt to land big hits.", "Land one hit of 300 or more to earn an extra Star!"],
    {
      fightTips: [
      { title: "Hit hard once", text: "Land a single match that deals 300 or more. Rainbow Charm, Combo, and your weapons all stack.", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/cat", label: "Fighter ability" }, { icon: "lorc/gems", label: "Weapon belt" }, { icon: "lorc/fist", label: "Hit harder" }] },
      lessons: [
      { title: "Build a big hit", body: ["Toot-Quill has thick skin. Land a single match that deals 300 or more for an extra Challenge Star!", "Pair Tabby’s Scrappy claws or Sly Fox’s Combo with Rainbow Charm or Snowball, then come back swinging."], demo: { type: "icons", items: [{ icon: "lorc/cat", label: "Scrappy" }, { icon: "caro-asercion/fox", label: "Combo" }, { icon: "lorc/fist", label: "300+ in one match" }] } },
    ],
      coach: "Tough hide! Land one big hit: 300 or more.",
      camp: { tab: "armory", label: "Tune your weapons at Camp" },
    }],
  ["power_cards", "feature", "Power & Holo Cards", "lorc/fist",
    "Power Cards (+5) and Holo Cards (+4 & ×1.2) hit much harder.",
    ["Match a Power Card (+5 base damage) or a shimmering Holo Card (+4 base damage & ×1.2 multiplier) to supercharge your match!", "Match 5 Power, Holo, or Gold cards for an extra Challenge Star!"],
    {
      fightTips: [
      { title: "Power & Holo Cards", text: "Look for Power Cards (+5) and shimmering Holo Cards (+4 & ×1.2) in the corner of cards — they make any match hit way harder.", anchor: "bottom" },
      { title: "Bonus hunter", text: "Match 5 Power, Holo, or Gold cards for an extra Challenge Star!", anchor: "top" },
    ],
      demo: { type: "set", attributes: ["shape", "color", "number"], valid: true, caption: "Match with a +5 Power Card: 6 + 5 = 11 base damage", cards: [{ shape: "squiggle", color: "purple", number: 1, shading: "solid", modifiers: { bonusPoints: 5 } }, c("sp2s"), c("sp3s")] },
      enables: "power",
      coach: "Power (+5) and Holo cards hit huge. Grab them!",
    }],
  ["charm", "feature", "Weapon Belt", "lorc/gems",
    "You keep every weapon you unlock! Bring up to 3 into battle — they trigger automatically.",
    ["You keep every weapon you unlock forever, and you can carry up to 3 on your Weapon Belt at once — they fire automatically whenever you match.", "Swap which weapons you carry anytime in the Weapon Belt tab before battle or at Camp. Boss wins later unlock extra belt slots too.", "On this stage, Flip-Blink also hops onto 1 card every 3 matches and flips it face-down — make any valid match to flip it right back!"],
    {
      fightTips: [
      { title: "Weapons trigger automatically", text: "No extra buttons to press — your equipped weapons fire on their own when you match.", anchor: "bottom" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/gems", label: "Keep forever" }, { icon: "lorc/gear-hammer", label: "Bring 3" }, { icon: "lorc/crossed-swords", label: "Auto-triggers" }] },
      coach: "Your weapons trigger automatically when you match!",
    }],
  ["rainbow", "rule", "Rainbow Matches", "lorc/rainbow-star",
    "All three colors different (orange, blue, pink) — that is all it takes!",
    ["Any valid match with one orange, one blue, and one pink card scores a Rainbow Match — shapes and numbers still follow normal match rules.", "Land 2 Rainbow Matches in this fight for an extra Star, and clearing the stage unlocks Rainbow Charm to supercharge every Rainbow Match you make!"],
    {
      fightTips: [
      { title: "Hunt for Rainbow Matches", text: "Match 3 different colors (orange, blue, pink). Equip Rainbow Charm to supercharge every Rainbow Match!", anchor: "bottom" },
    ],
      demo: { type: "set", attributes: ["shape", "color", "number"], valid: true, caption: "Three different colors: a Rainbow Match!", cards: [c("dr1s"), c("og2s"), c("sp3s")] },
      coach: "Three different colors = a Rainbow Match!",
      coachMark: { on: "rainbow", text: "Rainbow Match! Three different colors!" },
    }],
  ["time_bombs", "rule", "Time Bombs", "lorc/time-bomb",
    "Match the fused card before its timer hits zero.",
    ["Every few turns, a red Time Bomb badge lands on a board card with a 20-second fuse ticking down.", "Include that bombed card in any valid 3-card match before 0s to defuse it safely — if the fuse burns out, it explodes for 1 heart (Overshields can block the blast).", "Tip: spot the bomb card first and hunt for two partners that complete a match around it."],
    {
      fightTips: [
      { title: "Build around the bomb", text: "Find a match that INCLUDES the bomb card. Defuse 3 bombs for an extra Challenge Star!", anchor: "bottom" },
    ],
      demo: { type: "set", attributes: ["shape", "color", "number"], valid: true, caption: "Use the bombed card in a match to defuse it before 0s", cards: [{ shape: "diamond", color: "green", number: 2, shading: "solid", modifiers: { hasBomb: true, bombTimer: 20 } }, c("og2s"), c("sg2s")] },
      coach: "See the fuse? Use that card in a match, fast!",
    }],
  ["coins", "feature", "Coin Drops", "lorc/crown-coin",
    "Matches drop coins now. Gold +3 coin cards pay extra.",
    ["Every match drops coins now, and Gold +3 coin cards pay extra whenever you match them.", "Spend coins at Camp on Workshop upgrades and weapon tuning — every coin refunds 100% anytime."],
    {
      fightTips: [
      { title: "Coin drops", text: "Gold +3 coin cards drop extra coins when matched. Your coin total is up here.", anchor: "top" },
    ],
      demo: { type: "set", attributes: ["shape", "color", "number"], valid: true, caption: "Gold cards pay +3 coins when matched", cards: [{ shape: "diamond", color: "green", number: 2, shading: "solid", modifiers: { bonusMoney: 3 } }, c("dg1s"), c("dg3s")] },
      enables: "coins",
      coach: "Matches drop coins now. Gold +3 coin cards pay extra!",
    }],
  ["golden_mole", "threat", "Bling-Digger", "lorc/crown-coin",
    "Gleaming +2 coin cards pop up — chain clean matches to scoop them all!",
    ["Bling-Digger digs up gleaming +2 coin bonus cards across the board as you play.", "Scoop up bonus coins and win with 3+ moves left to earn a Challenge Star!"],
    {
      fightTips: [
      { title: "Bling-Digger & Spare Moves", text: "Match gleaming +2 coin cards for bonus coins, and win with 3+ moves left for an extra Star!", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/brain", label: "Bling-Digger" }, { icon: "lorc/crown-coin", label: "+2 Gleam" }, { icon: "lorc/flat-star", label: "3+ Moves Left" }] },
      coach: "Gleaming +2 coin cards! Scoop them up with moves to spare!",
    }],
  ["timer", "rule", "The Clock", "lorc/stopwatch",
    "Beat the foe before the countdown clock hits zero.",
    ["From Crash-Site Woods onward, timed battles replace move limits on almost every stage, so you can chain as many matches as you spot.", "Snooze-Jar cuts time-gaining weapons to a third here, so pack high-damage weapons instead and keep your pace brisk!"],
    {
      fightTips: [
      { title: "The clock", text: "No move limit this time — defeat the enemy before time runs out, and check Optional Challenges for extra Stars!", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/stopwatch", label: "Beat the clock" }, { icon: "lorc/crossed-swords", label: "Defeat Foe = Clear" }, { icon: "lorc/flat-star", label: "Challenges = ★" }] },
      coach: "No move limit. Beat the enemy before time runs out!",
    }],
  ["snares", "rule", "Snares", "lorc/wolf-trap",
    "Leave the snared card. Match the one it points at.",
    ["A snared card shows an arrow in its corner, pointing at a neighbor.", "Matching the snared card itself still scores, but costs a heart. Match the card its arrow points at instead to defuse the snare for +8 base damage."],
    {
      fightTips: [
      { title: "Follow the arrow", text: "An arrow in a card's corner? Leave that card alone and use the card it points at. Defuse 4 snares for extra Challenge Stars!", anchor: "bottom" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/wolf-trap", label: "Snared: −1 ♥" }, { icon: "delapouite/plain-arrow", label: "Points at…" }, { icon: "lorc/flat-star", label: "Defuse: +8" }] },
      coach: "Leave the snared card. Match where its arrow points.",
    }],
  ["triple_card", "threat", "Armored Card", "lorc/shield-reflect",
    "One card takes 3 matches to crack.",
    ["Commander Clank-Dome protects one card with heavy 3-hit armor — it stays on the board after a match until you crack all 3 plates.", "Explosions and lasers chip off a plate too, while generous 22-second bombs tick on the side. Crack the armored card to win bonus Challenge Stars!"],
    {
      demo: { type: "set", attributes: ["shape", "color", "number"], valid: true, caption: "The armored card loses one plate per match", cards: [{ shape: "oval", color: "purple", number: 3, shading: "solid", modifiers: { health: 3 } }, c("dp2s"), c("sp1s")] },
      coach: "The armored card takes 3 matches to crack.",
      coachMark: { on: "triple", text: "Armored card! Use it in 3 matches to break it." },
    }],
  ["hints", "feature", "Hints", "lorc/light-bulb",
    "Stuck? Tap the golden bulb to light up a match.",
    ["Tap the golden Hint bulb button during battle to highlight a full valid match on the board in bright yellow (it recharges after a brief cooldown).", "Inspector Shush-Lens keeps automatic stuck nudges off here, so your 3 starting manual hints are yours to spend whenever you hit a wall.", "Weapons like Crystal Orb keep your hint stash stocked in tougher fights."],
    {
      fightTips: [
      { title: "Hints", text: "Tap the yellow bulb to light up a match whenever you get stuck — Inspector Shush-Lens keeps free nudges off here!", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/light-bulb", label: "Reveal a match" }, { icon: "lorc/floating-crystal", label: "Hold more" }] },
      enables: "hints",
      coach: "Stuck? Tap the bulb. It lights up a match.",
      coachMark: { on: "hint", text: "Those glowing cards make a match. Tap them!" },
    }],
  ["duds", "threat", "Duds", "lorc/cross-mark",
    "Junk cards that can't be matched.",
    ["Junk-Worm leaves duds on the board. Dud cards can't be used in matches.", "Blasts, fire and lasers clear them. Trigger 3 explosions for an extra Challenge Star!"],
    {
      fightTips: [
      { title: "Blow up the junk", text: "Equip Blast Powder: every explosion clears junk and powers your Burn & Blast challenges!", anchor: "bottom" },
    ],
      demo: { type: "set", attributes: ["shape", "color", "number"], valid: false, caption: "Dud cards can't be selected", cards: [{ shape: "oval", color: "red", number: 1, shading: "solid", modifiers: { isDud: true } }, c("dg2s"), c("sp3s")] },
      coachMark: { on: "dud", text: "A dud appeared. It can't be matched, so ignore it." },
    }],
  ["face_down", "threat", "Face-Down Cards", "lorc/moon",
    "Hidden cards flip when you make matches.",
    ["Hoot-Beam turns cards face-down. You can't pick them until they flip.", "Each match you make has a good chance to flip them back up."],
    {
      demo: { type: "set", attributes: ["shape", "color", "number"], valid: false, caption: "Make matches to flip hidden cards", cards: [{ shape: "oval", color: "red", number: 1, shading: "solid", modifiers: { isFaceDown: true } }, c("or2s"), c("or3s")] },
      coachMark: { on: "face_down", text: "Hidden card! Make any match to flip it back over." },
    }],
  ["overshields", "feature", "Overshields", "lorc/checked-shield",
    "Block any heart loss — mistakes, bombs, traps, or enemy hits.",
    ["An Overshield absorbs any 1 heart loss from mistakes, bombs, thorns, or unparried foe strikes.", "Healing weapons like Mending Charm grant an Overshield whenever they trigger while your hearts are already full.", "Equip Life Link or Mending Charm to build thick Overshield protection and stay safe even at 1 heart."],
    {
      fightTips: [
      { title: "Overshields", text: "The blue shield beside your hearts absorbs any 1 heart loss — mistakes, traps, or enemy hits.", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/shining-heart", label: "Heal at full ♥" }, { icon: "lorc/checked-shield", label: "+1 Overshield" }, { icon: "lorc/shield-reflect", label: "Blocks next hit" }] },
      coach: "Overshields block any heart loss — heal full to stack!",
    }],
  ["dam_breaker", "feature", "Surge Mastery", "lorc/gear-hammer",
    "Ride Trait Surges for a massive ×5 burst.",
    ["Dam-Bot Chomp brings a sturdy health bar aboard S.S. Galaxy Noggin — when a Surge adds the 4th board feature, every unassisted hit leaps ×5!", "Stack your 5-weapon belt, Evolutions, and Tactical Parries — and collect all 3 pure-shape matches or break Links for Challenge Stars!"],
    {
      fightTips: [
      { title: "Ride the Surge", text: "Wait for the Surge (+1 Feature · ×5 damage) to crack Dam-Bot Chomp’s heavy health bar fast!", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/spark-spirit", label: "Trait Surge ×5" }, { icon: "lorc/flat-star", label: "All 3 Shapes" }] },
    }],
  ["high_stakes", "threat", "Double or Nothing", "lorc/imp",
    "Every hit doubles both ways — and time gear weakens.",
    ["Gamble-Imp Krax doubles every hit — your matches hit twice as hard, and mistakes cost 2 hearts.", "Time weapons are cut to a third here. Stack Evolutions, Trait Surge, and Synergy to unleash massive single-match hits!"],
    {
      fightTips: [
      { title: "One huge match", text: "Gamble-Imp Krax doubles every hit, both ways. Stack your belt to unleash a huge hit for Challenge Stars!", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/crossed-swords", label: "Double Damage" }, { icon: "lorc/broken-heart", label: "Double Hurt" }, { icon: "lorc/hourglass", label: "Time ⅓" }] },
    }],
  ["countdown", "threat", "15s Countdown Card", "lorc/stopwatch",
    "Match Viper-Clock's countdown card before 15 seconds run out.",
    ["Viper-Clock marks one card on the board with a 15-second countdown timer. Include that card in any valid match before it hits 0s to defuse it safely.", "Letting the timer reach zero costs 1 heart — spot the countdown card immediately and build your match around it."],
    {
      demo: { type: "set", attributes: ["shape", "color", "number"], valid: true, caption: "Match the 15s countdown card before it hits zero", cards: [{ shape: "squiggle", color: "green", number: 2, shading: "solid", modifiers: { hasCountdown: true, countdownTimer: 15 } }, c("sr2s"), c("sp2s")] },
      coachMark: { on: "countdown", text: "Countdown card! Match it before it reaches zero." },
    }],
  ["shuffle", "threat", "Board Shuffle", "lorc/cycle",
    "Every 60 seconds the board scrambles into new positions.",
    ["Honk-Vortex blasts across the table and shuffles where every card sits once every 60 seconds.", "None of the cards change shapes, colors, or numbers — only their spots move, so take a quick scan after each shuffle."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/cycle", label: "Every 60s" }] },
      coachMark: { on: "shuffle", text: "Shuffled! Same cards, new spots." },
    }],
  ["bombs", "threat", "Opening Bomb", "lorc/time-bomb",
    "Dr. Web-Plunger opens with a live 10-second bomb card.",
    ["As soon as the battle begins, Dr. Web-Plunger wires a 10-second bomb onto one board card — match that card before the fuse runs out, or it blows that card off the board.", "Tip: scan for the red bomb badge on move one and clear it immediately before settling into your main build."],
    {
      demo: { type: "set", attributes: ["shape", "color", "number"], valid: true, caption: "Match the bomb to defuse it", cards: [{ shape: "diamond", color: "purple", number: 1, shading: "solid", modifiers: { hasBomb: true, bombTimer: 10 } }, c("dp2s"), c("dp3s")] },
      coachMark: { on: "bomb", text: "Bomb! Use it in a match to defuse it." },
    }],
  ["attr_shading", "rule", "Shading & Surges", "lorc/stone-block",
    "Each added trait escalates damage (2 Traits = ×2, 3 = ×5, 4 = ×25) — and Surges add one more!",
    ["Shading introduces solid, striped, and open fills — each extra board trait ramps up all hits (2 Traits = ×2, 3 Traits = ×5, 4 Traits = ×25, 5 Traits = ×150).", "When a Surge hits, an extra trait switches on for 20–22 seconds — jumping every unassisted 4-trait hit by ×5!", "Watch the surge bar above the board. Line up a big base-damage match, Evolution, or Holo card and unleash it during the Surge."],
    {
      fightTips: [
      { title: "The surge bar", text: "The pink bar above the board fills up toward the next Surge. When it starts, an extra trait counts and every unassisted 4-trait hit leaps ×5!", anchor: "top" },
    ],
      demo: { type: "set", attributes: ["shape", "color", "number", "shading"], valid: true, caption: "During a surge, shading counts too: solid, striped, open → all different", cards: [c("og2s"), c("og2t"), c("og2o")] },
      quiz: [{ attributes: ["shape", "color", "number", "shading"], cards: [{ shape: "diamond", color: "red", number: 1, shading: "solid" }, { shape: "oval", color: "green", number: 2, shading: "solid" }, { shape: "squiggle", color: "purple", number: 3, shading: "striped" }], explain: "Shape, color and number are all different, but during a surge shading is solid, solid, striped. That breaks it." }, { attributes: ["shape", "color", "number", "shading"], cards: [{ shape: "diamond", color: "red", number: 2, shading: "striped" }, { shape: "diamond", color: "green", number: 2, shading: "striped" }, { shape: "diamond", color: "purple", number: 2, shading: "striped" }], explain: "Shape, number and shading are all the same, and color is all different. Every trait passes." }],
      coachMark: { on: "surge_start", text: "TRAIT SURGE! +1 Trait active — every hit leaps up to ×5! Spot one!" },
    }],
  ["charm_slots", "feature", "Weapon Slots", "lorc/belt-buckles",
    "3 slots to start, 4 after World 1, 5 after World 2 — build a Synergy belt!",
    ["Start with 3 weapon slots. Defeat World 1 Boss (1-10) for your 4th slot, World 2 Boss (2-10) for your 5th slot, plus an optional 6th slot in the Camp Workshop.", "Jammer-Zix cuts three kinds of weapon to a third at random, so spread your belt across synergistic jobs instead of stacking one trick.", "Check Optional Challenges on the Objectives tab — you can even toggle Compact Belt for extra Stars!"],
    {
      fightTips: [
      { title: "Spread out", text: "Jammer-Zix jams three weapon types to a third — mix your belt, land Perfect Parries, or trigger Echoes for Challenge Stars!", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/belt-buckles", label: "World 1 Boss: 4th" }, { icon: "lorc/belt-buckles", label: "World 2 Boss: 5th" }, { icon: "lorc/gear-hammer", label: "Workshop: 6th" }] },
    }],
  ["waves", "rule", "Waves", "lorc/radar-sweep",
    "Several alien foes, one after another.",
    ["Three alien waves step up back-to-back aboard S.S. Galaxy Noggin — beat one and the next marches in.", "Open every wave with your biggest match: Rally Horn adds massive damage to it!"],
    {
      fightTips: [
      { title: "Waves", text: "Three alien foes in a row — the clock pauses briefly as each wave steps up.", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/radar-sweep", label: "Wave 1" }, { icon: "lorc/shield-reflect", label: "Wave 2" }, { icon: "lorc/brain", label: "Wave 3" }] },
      coachMark: { on: "wave", text: "Next wave incoming!" },
    }],
  ["coin_rush", "rule", "Coin Rush", "delapouite/coins-pile",
    "Three alien waves, extra coins for Camp.",
    ["Three fast alien bazaar waves step right in aboard S.S. Galaxy Noggin, dropping extra coins on every match for your Camp Workshop.", "Beat all three waves fast with 30+ seconds left on the clock to score extra Challenge Stars!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/crown", label: "3 Waves" }, { icon: "delapouite/coins-pile", label: "Extra coins" }, { icon: "lorc/stopwatch", label: "30s+ left" }] },
    }],
  ["card_removal", "threat", "Shrinking Board", "lorc/cross-mark",
    "Tunnel-Bore pulls 1 card off the board every 20 seconds.",
    ["Every 20 seconds, Tunnel-Bore steals a random card from the board permanently without replacing it (down to 6 cards).", "Fewer cards means fewer open matches, so keep a crisp pace or bring Field Stone to widen the board back out."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/cross-mark", label: "−1 card / 20s" }] },
      coachMark: { on: "card_removed", text: "A card was stolen! The board shrinks." },
    }],
  ["attr_shift", "threat", "Shifting Cards", "lorc/crystal-shine",
    "Cards change a trait over time.",
    ["Chroma-Disco changes one trait on random cards every 20 seconds.", "The match you spotted a moment ago might be gone. Grab matches fast."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/crystal-shine", label: "Traits shift" }] },
      coachMark: { on: "attr_shift", text: "Cards shifted! Look again." },
    }],
  ["time_steal", "threat", "Time Thief", "lorc/hourglass",
    "Every match costs 5 seconds off your clock.",
    ["Chrono-Crow swipes 5 seconds off the clock each time you make a match, punishing rapid low-damage taps.", "Tip: stack Power cards, Holo cards, Evolutions, or Rainbow Matches so each swing takes a huge chunk out of Chrono-Crow's health."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/hourglass", label: "−5s / match" }] },
      coachMark: { on: "time_stolen", text: "Chrono-Crow stole 5 seconds!" },
    }],
  ["regen", "threat", "Regeneration", "lorc/heart-bottle",
    "The foe heals over time.",
    ["Orbit-Vulture heals 1 health every 10 seconds. Keep up the pressure!", "Out-damage the healing with Lasers and huge Overkill hits to crush its Challenge Stars!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/heart-bottle", label: "+1 Health / 10s" }] },
      coachMark: { on: "regen", text: "The foe is healing. Keep the pressure on!" },
    }],
  ["inactivity", "threat", "Restless Foe", "lorc/fireball",
    "Go 35 seconds without a match and DJ Ram-Toaster charges.",
    ["DJ Ram-Toaster builds up a charge bar whenever you pause — if 35 seconds pass without a match, it slams straight into you for 1 heart.", "Tip: make even a simple quick match to reset the charge timer whenever you feel stuck."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/stopwatch", label: "35s idle → −1 ♥" }] },
      coachMark: { on: "inactivity", text: "DJ Ram-Toaster charged! Keep matching to hold it off." },
    }],
  ["surge_stack", "rule", "Ride the Wave", "lorc/big-wave",
    "Big base damage + multipliers skyrocket ×5 during a 4th-trait Surge.",
    ["Adding board traits escalates every hit (×2 → ×2.5 → ×5 → ×6) — and a 4th-trait Surge leaps ×5 on top of every Synergy hook, active Evolution, Holo card (+4 & ×1.2), and primed multiplier.", "Build up base damage and Synergy stacks before the Surge, then unleash them when the extra feature turns on for a massive ×5 burst.", "Unleash a mega-surge burst to topple the foe and sweep its Optional Challenges!"],
    {
      fightTips: [
      { title: "Save your burst", text: "Hold a primed multiplier, Holo card, or Evolution burst until the surge bar turns pink, then fire your match for ×5 damage!", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/fist", label: "Stack Base" }, { icon: "lorc/stone-block", label: "+1 Trait · ×5" }, { icon: "lorc/big-wave", label: "Big Surge!" }] },
    }],
  ["fast_timer", "threat", "Overclocked Clock", "lorc/stopwatch",
    "Clock runs 20% faster, and every match hits 20% harder.",
    ["Hyper-Buzz speeds up the fight clock by 20%, shrinking the round into a crisp sprint.", "To balance the pace, every valid match you make hits 20% harder too — lean into fast rhythm and burst weapons!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/stopwatch", label: "+20% clock" }, { icon: "lorc/crossed-swords", label: "+20% damage" }] },
    }],
  ["double_damage", "threat", "Glass Cannon", "lorc/broken-heart",
    "Mistakes cost 2 hearts, and every match deals double damage.",
    ["Sting-Lotus doubles every hit in both directions — clean matches deal twice as much damage, while a wrong match costs 2 full hearts.", "Tip: take an extra beat to confirm your 3rd card, or carry Overshields to absorb a slip safely."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/broken-heart", label: "Double Hurt" }, { icon: "lorc/crossed-swords", label: "Double Damage" }] },
    }],
  ["invalid_punish", "threat", "Harsh Penalty", "lorc/cross-mark",
    "Every wrong match removes 2 extra cards permanently.",
    ["Magistrate Frost-Mind strips 2 extra cards off the board for good every time you make a wrong match.", "Tip: slow down just enough to verify every active trait — keeping the board full gives you far faster matches."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/cross-mark", label: "Mistake → −2 cards" }] },
    }],
  ["final_boss", "threat", "All the Brains", "lorc/brain",
    "Links 3 Synapse cards & audits repeated match patterns — switch patterns to outsmart!",
    ["Every 20 seconds, All the Brains links 3 cards with Synapse Chains. Clear all 3 to trigger Brain-Melt Overload (×2.5 damage) before they jolt you for −1 ♥!", "Repeating the same match pattern back-to-back dampens damage (×0.75); switching patterns scores ×1.25 Outsmart."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/brain", label: "Synapse ×2.5" }, { icon: "delapouite/sparkles", label: "Switch ×1.25" }] },
    }],
  ["final_boss_hydra", "threat", "Nebula Tri-Hydra", "lorc/hydra",
    "Three cosmic heads in sequence — shifting traits, 12s Nebula Bombs & 4-Trait Surge!",
    ["Head I shifts card traits & ticks 14s countdowns. Head II plants 12s Nebula Bombs with rapid 1-2-3 Parries. Head III ignites 4-Trait Surges & All-Unique Hydra Apocalypse!", "Defeat all 3 cosmic heads before the clock runs out — and check Objectives for legendary 5★ Overlord challenges!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/hydra", label: "3 Cosmic Heads" }, { icon: "lorc/time-bomb", label: "12s Bombs" }] },
    }],
  ["final_boss_chrono", "threat", "Chrono-Architect Zero", "lorc/hourglass",
    "Swings between HYPER-ERA (fast clock, +50% damage) and STASIS-ERA (frozen clock + Time-Shatter)!",
    ["Every 15s, Chrono-Architect Zero flips between HYPER-ERA (fast 1.6× clock, +50% match damage) and 8s STASIS-ERA (frozen clock, Temporal Ice & Time-Shatter charge).", "Matches in Stasis thaw ice and charge a massive Time-Shatter burst on return to Hyper-Era — and every Chrono-Paradox Perfect Parry steals +8s!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/hourglass", label: "Hyper ↔ Stasis" }, { icon: "lorc/stopwatch", label: "+8s Parry Steal" }] },
    }],
  ["polar", "threat", "Cryo-Cortex", "lorc/snowflake-1",
    "Hits hurt double. Lasers fizzle.",
    ["Cryo-Cortex doubles damage both ways and cuts laser weapons to a third.", "Build around Burn, Board-Slot Power, or Holo gear to conquer its Optional Challenges!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/broken-heart", label: "Double Hurt" }, { icon: "lorc/laser-warning", label: "Lasers ⅓" }] },
    }],
  ["one_eyed", "threat", "The Glare", "lorc/third-eye",
    "Gaze Drain countdowns, shifting traits, and weaker hint weapons.",
    ["Oracle Cyclo-Vox marks a 10-second Gaze Drain countdown card every 16 seconds, shifts a card trait every 12 seconds, and cuts hint-weapon chances to a third.", "Manual hints still work when you need one — awaken 2 different Evolutions or land 4 Rainbow Matches for extra Challenge Stars!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/stopwatch", label: "10s Gaze Drain" }, { icon: "lorc/crystal-shine", label: "12s Shifts" }] },
    }],
  ["feral", "threat", "Fang-Dominion", "lorc/claw-slashes",
    "Duds, armor and a shrinking board.",
    ["Fang-Dominion deals 10% duds, armors one card (3 hits to crack), and removes a card every 12 seconds.", "Break the armored card early and pair Sticky clears or doubled triggers for its Challenge Stars!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/cross-mark", label: "10% Duds" }, { icon: "lorc/shield-reflect", label: "Armor (3 hits)" }, { icon: "lorc/stopwatch", label: "−1 card / 12s" }] },
    }],
  ["kraken", "threat", "Tentacle Lock", "delapouite/kraken-tentacle",
    "Wraps one weapon type every 18s — match the locked card to snap it!",
    ["Admiral Tentacortex wraps 1 random weapon type every 18s (cutting it to a third) and marks a 12-second countdown card, while shuffling the board every 32s.", "Match the marked card to snap the tentacle for ×1.5 damage and hold 2 Weapon Evolutions active at once for Challenge Stars!"],
    {
      demo: { type: "icons", items: [{ icon: "delapouite/kraken-tentacle", label: "Tentacle Lock" }, { icon: "lorc/cycle", label: "32s Shuffle" }, { icon: "lorc/crystal-shine", label: "2 Evolutions Active" }] },
    }],
  ["world_eater", "threat", "Void-Maw Omega", "lorc/daemon-skull",
    "The board is being eaten.",
    ["Void-Maw Omega swallows 2 extra cards per match (3 on a mistake) and removes another every 10 seconds, with a 50% faster clock and a 25-second Heavy Slam (−2 ♥).", "Grow the board with Field Size weapons and stay sharp to survive the devouring!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/cross-mark", label: "−2 cards / match" }, { icon: "lorc/stopwatch", label: "+50% clock" }, { icon: "lorc/broken-heart", label: "25s Slam −2 ♥" }] },
    }],
  ["porcupine", "threat", "Needles", "lorc/claw-slashes",
    "One wrong match costs three cards.",
    ["Viceroy Quill-Star removes 3 cards on every mistake, doubles damage dealt and taken, and lands a Heavy Slam (−2 ♥) if you go 35 seconds without a match.", "Play clean, stack your Evolutions, and keep moving!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/cross-mark", label: "Mistake: −3 cards" }, { icon: "lorc/broken-heart", label: "Double Hurt" }, { icon: "lorc/stopwatch", label: "35s Slam −2 ♥" }] },
    }],
  ["elite", "threat", "Elite Foe: Hoarder", "lorc/crown-coin",
    "Every match you make costs you a card.",
    ["Elite foes sit on side paths. They are optional, much tougher, and guard better loot.", "Vault-Beav takes one extra card each time you match, and another every 18 seconds. The board keeps shrinking."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/daemon-skull", label: "Elite" }, { icon: "lorc/cross-mark", label: "−1 card / match" }] },
    }],
  ["sabotage", "threat", "Sabotage", "lorc/gear-hammer",
    "Three random weapon types are cut to a third.",
    ["Jammer-Zix tampers with three kinds of weapon at random, cutting each to a third of its chance in this fight.", "Mix your belt across different weapon types and lean on your fighter's passives."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/gear-hammer", label: "3 weapons ⅓" }] },
    }],
  ["double_armor", "threat", "Double Armor", "delapouite/golem-head",
    "Two armored cards, and blasts & lasers weaken.",
    ["Monolith-Brain brings two armored cards. Each needs three matches to break.", "Explosions and lasers are cut to a third here, so you have to break the armor by hand."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/shield-reflect", label: "2 armored" }, { icon: "lorc/bright-explosion", label: "Blasts & Lasers ⅓" }] },
    }],
  ["instant_death", "threat", "No Hesitation", "lorc/fist",
    "30 seconds without a match triggers a Heavy Slam (−2 ♥).",
    ["Slam-Cortex lands a Heavy Slam (−2 ♥) if you go 30 seconds without a match.", "Mistakes cost 2 hearts, your matches hit twice as hard, and Slam-Cortex heals over time."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/stopwatch", label: "30s Slam −2 ♥" }, { icon: "lorc/broken-heart", label: "Double Hurt" }] },
    }],
  ["bomb_swarm", "threat", "Bomb Swarm", "lorc/time-bomb",
    "Bombs keep coming.",
    ["Elite foes sit on side paths. They are optional, much tougher, and guard better loot. Some lead to even harder elites.", "Detonator Swarm-Pods wire a bomb into about one in four new cards, plant an 8-second countdown card, and cut fire weapons to a third. Defuse bombs fast for extra Stars!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/time-bomb", label: "Many bombs" }, { icon: "lorc/stopwatch", label: "8s countdown" }] },
    }],
  ["deep_dark", "threat", "The Deep", "lorc/moon",
    "Hidden cards, shuffling, and a foe that heals.",
    ["Ink-Nebula hides a third of the cards, shuffles the board every 30 seconds, and heals as time passes.", "Three things you have learned, all at once."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/moon", label: "Hidden" }, { icon: "lorc/cycle", label: "Shuffle" }, { icon: "lorc/heart-bottle", label: "Heals" }] },
    }],
  ["dragon", "threat", "Arch-Psychic Draconis", "lorc/dragon-head",
    "Armored Dragon Scales, a 35% faster clock, and double damage.",
    ["Two armored Dragon Scale cards (3 hits each). The clock runs 35% faster, and damage is doubled both ways (mistakes cost 2 hearts, matches hit twice as hard).", "Bring a sharp Weapon Belt and evolved weapons."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/shield-reflect", label: "2 Armored (3 hits)" }, { icon: "lorc/stopwatch", label: "+35% clock" }, { icon: "lorc/broken-heart", label: "Double Damage" }] },
    }],
  ["no_mercy", "threat", "No Mercy", "lorc/grim-reaper",
    "No hints, weak time gear, double damage.",
    ["Chrono-Reaper Nyx switches off hints, cuts time weapons to a third, and heals quickly.", "Mistakes cost 2 hearts. Play clean or not at all."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/light-bulb", label: "No hints" }, { icon: "lorc/broken-heart", label: "Double Hurt" }] },
    }],
  ["cobra", "threat", "Circuit Trap", "lorc/lightning-branches",
    "Shifting traits, fused cards and snares.",
    ["Fang-Circuit shifts traits every 15 seconds and wires bomb timers onto random cards.", "Snares cover the board too — defuse them fast for bonus damage and Challenge Stars!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/crystal-shine", label: "Shifts" }, { icon: "lorc/time-bomb", label: "Bombs" }, { icon: "lorc/wolf-trap", label: "Snares" }] },
    }],
  ["savage", "threat", "Razor-Pulse", "lorc/claw-slashes",
    "A sprinting clock that bites every match.",
    ["Razor-Pulse runs the clock 50% faster, takes 4 seconds per match, and plants bombs.", "Few, huge matches win here. Combo, Hot Streak and evolutions are your friends."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/stopwatch", label: "×1.5 clock" }, { icon: "lorc/hourglass", label: "−4s / match" }, { icon: "lorc/time-bomb", label: "Bombs" }] },
    }],
  ["abyss", "threat", "Oracle Chamber", "lorc/third-eye",
    "Hidden cards, shuffles and a short fuse.",
    ["Octo-Oracle hides 30% of new cards, shuffles every 40 seconds, and plants a 10-second countdown card.", "Trigger 3 Weapon Evolutions to rack up Challenge Stars!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/moon", label: "Hidden" }, { icon: "lorc/cycle", label: "Shuffle" }, { icon: "lorc/stopwatch", label: "10s countdown" }] },
    }],
  ["practice", "rule", "Cardboard UFO Dummy", "lorc/target-dummy",
    "It never falls and there is no clock. Try anything.",
    ["The dummy has endless health. There is no clock and no move limit: stay as long as you like.", "Everything you have learned so far is switched on. Pick a fighter and weapons on the way in and see what they do together.", "If you run out of hearts they simply refill. Nothing here earns stars or coins, and nothing is lost. Press Done when you have had enough."],
    {
      fightTips: [
      { title: "No pressure", text: "The dummy never falls and nothing runs out. Try a fighter, a weapon, an evolution. Press DONE up here when you have had enough.", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/target-dummy", label: "Endless health" }, { icon: "lorc/stopwatch", label: "No clock" }, { icon: "lorc/shining-heart", label: "Hearts refill" }] },
    }],
  ["fighter_healing", "fighter", "Orange Tabby: Nine Lives & Scrappy", "lorc/cat",
    "Low health is a weapon.",
    ["Nine Lives: start Wave 1 with 1 Overshield (blocks any 1 hit in Wave 1), and once per fight a knockout leaves you on 1 heart instead.", "Scrappy: every match deals +4 base damage, plus +3 more for each heart you are missing."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/broken-heart", label: "2 hearts down…" }, { icon: "lorc/fist", label: "…+10 per match" }, { icon: "lorc/cat", label: "Nine Lives" }] },
      coachMark: { on: "nine_lives", text: "Nine Lives! Tabby landed on its feet with 1 heart, and Scrappy makes every match hit harder now." },
    }],
  ["fighter_fire", "fighter", "Sly Fox: Combo & Hot Streak", "caro-asercion/fox",
    "Never stop moving.",
    [`Combo: a manual match within ${FOX_WIN_S} of your last one adds a step, +${FOX_STEP} base damage each, up to +${FOX_MAX}. A mistake breaks it.`, `Hot Streak: every 3 Combo steps arms your next manual match for +${FOX_HS_DMG} base damage and ${FOX_HS_MULT} (Echo Matches never steal it).`],
    {
      fightTips: [
      { title: "Reach Combo 4", text: `Chain 4 matches within ${FOX_WIN_S} of each other. Pounce-Bloop hates it — hit Combo 4 for an extra Star!`, anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/stopwatch", label: `Match under ${FOX_WIN_SHORT}` }, { icon: "lorc/lightning-branches", label: `+${FOX_STEP} Combo (up to +${FOX_MAX})` }, { icon: "lorc/fireball", label: `Every 3: +${FOX_HS_DMG} ${FOX_HS_MULT}` }] },
      coachMark: { on: "combo", text: `Combo! Keep matching within ${FOX_WIN_S}. Every 3 steps arms your next manual match for +${FOX_HS_DMG} & ${FOX_HS_MULT}.` },
    }],
  ["fighter_grudge", "fighter", "Panda: Last Stand", "delapouite/panda",
    "Live on the edge: Double Damage at 1 heart.",
    ["Last Stand: while at 1 heart, you deal Double Damage.", "Drop down to 1 heart early for huge double-damage hits, or pair with Overshields to stay safe on the edge."],
    {
      fightTips: [
      { title: "Play on the edge", text: "Drop to 1 heart to activate Last Stand for Double Damage — big hits clear Challenge Stars fast!", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/broken-heart", label: "Drop to 1 Heart" }, { icon: "lorc/fist", label: "Last Stand" }, { icon: "lorc/crossed-swords", label: "Double Damage" }] },
      coachMark: { on: "last_stand", text: "Last Stand! At 1 heart, Panda deals Double Damage." },
    }],
  ["fighter_foresight", "fighter", "Emperor Penguin: Patience & Deep Freeze", "delapouite/penguin",
    "Slow, deliberate, deadly.",
    [`Patience: a match made ${PENGUIN_PAT_S} or more after your last one deals +${PENGUIN_PAT_DMG} base damage (keeps ticking during Deep Freeze).`, `Deep Freeze: every Rainbow Match (all 3 colors) freezes the clock and foe for ${PENGUIN_FREEZE_S} — letting you line up Patience Rainbows.`],
    {
      fightTips: [
      { title: "Hunt Rainbows", text: "Chrono-Swoop speeds up the clock, and every Rainbow Match freezes it. Land 4 Rainbow Matches for Challenge Stars!", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/hourglass", label: `${PENGUIN_PAT_SHORT}+ Match: +${PENGUIN_PAT_DMG}` }, { icon: "lorc/rainbow-star", label: "Rainbow Match" }, { icon: "lorc/snowflake-1", label: `Freeze ${PENGUIN_FREEZE_SHORT}` }] },
      coachMark: { on: "freeze", text: "Deep Freeze! The clock and the foe stand still. Take your time." },
    }],
  ["fighter_growth", "fighter", "Corgi: Zoomies & Fetch", "delapouite/sitting-dog",
    "Shape the board.",
    ["Zoomies: every 5th manual match re-deals the board clean, creates 2 Power cards (+5 bonus damage), and grants 1 Shield.", "Fetch: matching a Power (+5), Gold, or Holo card brings a new one onto the board."],
    {
      fightTips: [
      { title: "Keep fetching", text: "Every Power, Gold, or Holo card you match brings another. Match 8 for Challenge Stars!", anchor: "bottom" },
    ],
      demo: { type: "icons", items: [{ icon: "delapouite/jumping-dog", label: "5th Match: Zoomies" }, { icon: "lorc/fist", label: "2 Power Cards (+5)" }, { icon: "delapouite/sitting-dog", label: "Fetch another" }] },
      coachMark: { on: "redeal", text: "Zoomies! A fresh, clean board." },
    }],
  ["fighter_oracle", "fighter", "Axolotl: Big Scoop & Tidal Counter", "caro-asercion/axolotl",
    "Ride the counter-wave and unleash Echo Matches.",
    ["Big Scoop: every 6th manual match triggers an Echo Match — full match damage and every on-match effect.", "Tidal Counter: +35% Perfect Parry window; every Parry deals +8 splash damage and surges Big Scoop 2 matches closer."],
    {
      fightTips: [
      { title: "Ride the tide", text: "Counter Hydro-Pinch to surge Big Scoop into a bonus Echo Match and beat the clock for Challenge Stars!", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/big-wave", label: "+35% Parry" }, { icon: "caro-asercion/axolotl", label: "Surge Scoop" }, { icon: "lorc/echo-ripples", label: "Echo Match" }] },
      coachMark: { on: "scoop", text: "Big Scoop! Axolotl triggered an Echo Match." },
    }],
  ["fighter_cairn", "fighter", "Cairn Turtle: Turtle Spot", "lorc/turtle",
    `Grow one Turtle spot +${CAIRN_STEP} each match — skip it 3 times to shatter it for Double Damage!`,
    [`+ One board position starts with a Turtle icon (+${CAIRN_START} damage). Every match including that spot adds +${CAIRN_STEP} damage to it (+${CAIRN_START} → +${CAIRN_START + CAIRN_STEP} → +${CAIRN_START + CAIRN_STEP * 2}…).`, `− Matches without the Turtle spot deal ${CAIRN_LESS}% less damage. Skip it 3 matches in a row and it shatters for Double its damage and vanishes permanently.`],
    {
      demo: { type: "icons", items: [{ icon: "lorc/turtle", label: `Spot +${CAIRN_STEP} / Match` }, { icon: "lorc/turtle-shell", label: `Off-Spot −${CAIRN_LESS}%` }, { icon: "lorc/bright-explosion", label: "3 Skips = Double" }] },
      coachMark: { on: "cairn_chisel", text: "Turtle Spot grew! 3 skips shatter it for Double Damage!" },
    }],
  ["fighter_drake", "fighter", "Ember Tiger: Crucible Blaze", "delapouite/tiger-head",
    `Chain ${EMBER_S} burning Embers for rising +${EMBER_START} → +${EMBER_START + EMBER_STEP} → +${EMBER_START + EMBER_STEP * 2}… damage!`,
    [
      `+ Every match lights 1 random Ember card for ${EMBER_S} (always guaranteed to be part of a valid match!). Match it anytime before time runs out for +${EMBER_START} damage, growing by +${EMBER_STEP} for each successful burn in a row (+${EMBER_START} → +${EMBER_START + EMBER_STEP} → +${EMBER_START + EMBER_STEP * 2}…).`,
      `− Matching without a live Ember deals ${EMBER_LESS}% less damage (${EMBER_COLD}) and resets your streak; unharvested Embers burn out into temporary Ash Duds and reset your streak.`,
    ],
    {
      demo: { type: "icons", items: [{ icon: "lorc/campfire", label: `${EMBER_S} Live Ember` }, { icon: "lorc/fireball", label: `+${EMBER_START} (+${EMBER_STEP}/Burn)` }, { icon: "lorc/stone-block", label: `Skip −${EMBER_LESS}% / Ash` }] },
      coachMark: { on: "ember_kindle", text: `Live Ember lit (${EMBER_S})! It's guaranteed to have a match — grab it anytime for +${EMBER_START}, growing +${EMBER_STEP} each burn in a row!` },
    }],
  ["fighter_prism", "fighter", "Plump Pig: Chromatic Ladder", "lorc/pig-face",
    "Make matches with more differing features in a row — never repeat twice!",
    ["+ Make matches with more differing features in a row (1, then 2, then 3+) for bigger damage and evolution charge.", `− Repeating the same number of differences twice in a row deals ${PIG_LESS}% less damage and resets the ladder.`],
    {
      demo: { type: "icons", items: [{ icon: "delapouite/prism", label: "Climb 1→2→3+" }, { icon: "lorc/rainbow-star", label: "Bigger Hits" }, { icon: "lorc/pig-face", label: "No Repeats!" }] },
      coachMark: { on: "ladder_climb", text: "Chromatic Ladder! Climb more differences in a row — no repeats!" },
    }],
  ["fighter_raccoon", "fighter", "Bandit Raccoon: Counterfeit Stamp", "delapouite/raccoon-head",
    "Turn exact 1-trait near-misses into explosive Contraband Matches.",
    [`+ Start with a Forgery Stamp (recharges every ${RACCOON_EVERY} honest manual matches). While stamped, any 1-trait-off near-miss fires as a full +${RACCOON_FLAT} & ${RACCOON_MULT} Contraband Match!`, `− Honest matches deal ${RACCOON_LESS}% less damage (${RACCOON_HONEST}), and any un-forged mistake triggers a Felony Bust (−2♥).`],
    {
      demo: { type: "icons", items: [{ icon: "delapouite/post-stamp", label: `Every ${RACCOON_EVERY}: Stamp` }, { icon: "lorc/spark-spirit", label: `+${RACCOON_FLAT} & ${RACCOON_MULT}` }, { icon: "lorc/broken-heart", label: "Un-forged Miss = −2♥" }] },
      coachMark: { on: "contraband", text: `Contraband Match! Exact 1-trait near-misses hit for full +${RACCOON_FLAT} & ${RACCOON_MULT} while keeping your streaks alive.` },
    }],
  ["fighter_octopus", "fighter", "Crafty Platypus: Shell Game", "ui/platypus",
    "Remember newly flipped face-down cards to build a rising blind-match chain.",
    ["+ After every match, 1 new card flashes face-up for 2.5s before flipping face-down. Matching a face-down card deals ×1.30 damage and adds +30% for every consecutive face-down match (×1.60, ×1.90, ×2.20...)", "− Skipping face-down cards resets your chain (and lets more cards flip face-down so you can sweep 3 at once!). A wrong guess on a face-down card flips it up and costs 3s — Free Peek anytime."],
    {
      demo: { type: "icons", items: [{ icon: "lorc/drama-masks", label: "2.5s Flash → Flip" }, { icon: "delapouite/sparkles", label: "×1.30 (+30% Chain)" }, { icon: "lorc/eyeball", label: "Free Peek" }] },
      coachMark: { on: "shell_veil", text: "Shell Game! Remember this card before it flips face-down, then match it for ×1.30 (+30% per consecutive face-down match) — or Free Peek anytime." },
    }],
  ["fighter_storm", "fighter", "Chill Capybara: Voltaic Storm", "caro-asercion/capybara",
    `Match All-Bolt matches to flip ON extra traits and ride a ${CAPY_S} lightning dare.`,
    [`+ An All-Bolt match flips ON +1 extra trait (up to ×5 damage on the 4th trait) and starts a ${CAPY_S} Storm countdown. Match All-Bolt again during Storm to escalate to +2 traits (up to ×30 damage) & +${CAPY_S}!`, `− Fail to land an unhinted match before the ${CAPY_S} Storm expires → lose 1♥. Matches outside a Storm deal ${CAPY_LESS}% less damage (${CAPY_CALM}).`],
    {
      demo: { type: "icons", items: [{ icon: "sbed/electric", label: "All-Bolt: +1 Trait" }, { icon: "lorc/stopwatch", label: `${CAPY_S} Unhinted` }, { icon: "lorc/lightning-branches", label: `T2: +2 Traits (+${CAPY_S})` }] },
      coachMark: { on: "storm_start", text: `Voltaic Storm! Score an unhinted match within ${CAPY_S} to ride the extra-trait burst safely — or hit All-Bolt again for +2 traits!` },
    }],
  ["fighter_viper", "fighter", "Sleepy Sloth: Slow Stretch", "caro-asercion/sloth",
    `Rest patiently for a boost, then chain 2–3 matches inside ${SLOTH_CHAIN_WORD}!`,
    [`+ Waiting up to ${SLOTH_COIL_S} boosts your next match up to 50% stronger. After Match 1, land Match 2 within ${SLOTH_CHAIN_S} to stay safe, and land Match 3 within ${SLOTH_CHAIN_S} for Double Damage!`, `− After Match 1, failing to land Match 2 inside ${SLOTH_CHAIN_WORD} costs 1 heart!`],
    {
      demo: { type: "icons", items: [{ icon: "lorc/hourglass", label: "Wait → +50%" }, { icon: "lorc/stopwatch", label: `${SLOTH_CHAIN_S} Match #2` }, { icon: "lorc/claw-slashes", label: "3rd = Double" }] },
      coachMark: { on: "viper_strike", text: `Chain started! Match again in ${SLOTH_CHAIN_S} — a 3rd deals Double Damage!` },
    }],
  ["fighter_hare", "fighter", "March Hare: The 4/4 Pocket", "delapouite/rabbit",
    "Hit the pulsing emerald beat pocket — never rush, never drag.",
    [`+ Match inside the ${HARE_MIN_S}–${HARE_MAX_S} Beat Pocket (Perfect Parries always count On-Beat) to climb Harmony (+${HARE_FLAT} & +${HARE_PCT}% per stack, max ${HARE_MAX_STACKS} = +${HARE_MAX_FLAT} & ${HARE_MAX_MULT}) and double your next weapon trigger every 2nd beat at Peak (4+ stacks)!`, `− Rushing too early OR dragging too late deals ${HARE_OFF_LESS}% less damage (${HARE_OFF_MULT}) and resets Harmony.`],
    {
      demo: { type: "icons", items: [{ icon: "delapouite/metronome", label: `${HARE_MIN_S}–${HARE_MAX_S} Pocket` }, { icon: "lorc/echo-ripples", label: `Max +${HARE_MAX_FLAT} ${HARE_MAX_MULT}` }, { icon: "delapouite/rabbit", label: "No Rush/Drag" }] },
      coachMark: { on: "beat_hit", text: `On-Beat! Stay inside the emerald beat pocket to climb Harmony up to +${HARE_MAX_FLAT} & ${HARE_MAX_MULT}.` },
    }],
  ["fighter_monkey", "fighter", "Monkey: Third-Card Crown", "lorc/monkey",
    "Tap two ordinary cards first, then pick your strongest card 3rd for Triple Damage!",
    ["+ Your 3rd selected card in a match deals Triple Damage (plus triple Holo shine and Gold coins)! Save your strongest Power, Holo, Board-Slot Power, or Gold card for last.", "− Your 1st and 2nd selected cards count for half — tapping a strong card early wastes its bonus!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/crown", label: "3rd = Triple" }, { icon: "delapouite/sparkles", label: "1st & 2nd = Half" }, { icon: "lorc/crown-coin", label: "Power, Holo & Gold" }] },
      coachMark: { on: "monkey_crown", text: "Third-Card Crown! Pick your strongest card 3rd for Triple!" },
    }],
  ["workshop", "feature", "The Workshop", "lorc/gear-hammer",
    "Spend coins on permanent upgrades & weapon tuning at Camp.",
    ["Spend Coins at Camp on permanent upgrades (extra Hearts, stronger hits, bonus Coins) and Weapon Tuning to power up your favorite gear.", "Every Workshop upgrade refunds 100% of its coins anytime!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/gear-hammer", label: "Tune Gear" }, { icon: "lorc/crown-coin", label: "Camp Boosts" }, { icon: "lorc/recycle", label: "100% Refund" }] },
    }],
  ["purity_chain", "feature", "Escalating Purity", "lorc/lightning-branches",
    "Climb from simple matches up to All Unique Matches!",
    ["Match 1 differing trait, then 2 differing traits, then a 3+ differing All Unique Match for chunky base damage and extra coins!", "Mistakes reset the chain."],
    {
      fightTips: [
      { title: "Climb the ladder", text: "Match a simple 1-trait-different match first, then 2-different, then an All Unique Match for chunky base damage and coins!", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/stone-block", label: "1-Different" }, { icon: "lorc/lightning-branches", label: "2-Different (+damage)" }, { icon: "lorc/rainbow-star", label: "All Unique (Max!)" }] },
      enables: "purity",
      coachMark: { on: "purity", text: "Escalating Purity! Rising trait variety deals bonus base damage and drops extra coins." },
    }],
  ["evolutions", "feature", "Evolutions", "lorc/crystal-shine",
    "Pick 1 of 3 Evolutions per weapon — hit its in-fight goal to awaken it!",
    ["Every Armory weapon has 3 Evolutions unlocked through Bounties. Pick 1 to equip per weapon in Camp or Level Preview.", "Hit a weapon’s in-fight goal to awaken it! Permanent evolutions (∞) stay active all fight and power up again when re-triggered, while One-Shot evolutions unleash a single huge finisher."],
    {
      fightTips: [
      { title: "Belt evolution progress", text: "Each equipped weapon tracks its evolution right on your Weapon Belt. Blast Powder’s Marked Column awakens after 3 explosions!", anchor: "top" },
      { title: "Awaken an evolution", text: "Permanent evolutions stay active all fight (re-trigger to power up!), while One-Shot evolutions fire a single huge finisher. Tap any belt weapon to check its goal!", anchor: "top" },
    ],
      demo: { type: "icons", items: [{ icon: "lorc/archery-target", label: "Hit Goal" }, { icon: "lorc/crystal-shine", label: "∞ All Fight" }, { icon: "lorc/power-lightning", label: "Power Up / 1-Shot" }] },
      lessons: [
      { title: "Pick 1 of 3 Evolutions", body: ["Every weapon in the Armory has 3 distinct Evolutions. Your starter evolution, Marked Column on Blast Powder, is ready right away!", "Tap any weapon in Camp Armory or Level Preview to inspect its Synergy tags and swap between its unlocked Evolutions in one tap."], demo: { type: "icons", items: [{ icon: "lorc/bright-explosion", label: "Blast Powder" }, { icon: "lorc/sparky-bomb", label: "Marked Column" }, { icon: "lorc/crystal-shine", label: "1 of 3 Evolutions" }] } },
      { title: "Chase the goal mid-fight", body: ["Every equipped weapon tracks its own goal right on your Weapon Belt (like triggering 3 explosions on Blast Powder for Marked Column).", "When a belt slot glows warm amber, you are one step away from evolving! Tap any belt weapon mid-fight to check its goal."], demo: { type: "icons", items: [{ icon: "lorc/archery-target", label: "Hit Goal" }, { icon: "lorc/power-lightning", label: "Almost Ready" }, { icon: "lorc/crystal-shine", label: "∞ Permanent" }] } },
      { title: "Permanent power-ups & One-Shots", body: ["Permanent evolutions stay active for the entire rest of the fight — and hitting their goal again powers them up to a higher Tier!", "One-Shot evolutions unleash one dramatic game-changing finisher when triggered, then recharge so you can set up another huge turn."] },
    ],
      enables: "evolutions",
      coach: "Watch your weapon belt — hit its goal to evolve!",
      coachMark: { on: "evo_almost", text: "Almost ready! One more step to evolve your weapon!" },
    }],
  ["bounty_board", "feature", "Bounty Board", "lorc/trophy",
    "Every Armory weapon opens its own Bounties — unlock Evolutions & new gear!",
    ["Unlocking any Armory weapon opens 3 weapon-linked Bounties tailored to it — 215 Bounties total across the campaign.", "Play your favorite weapons to complete feats that unlock their own Evolutions, brand-new Armory weapons, and big coin payouts!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/gems", label: "Try Weapons" }, { icon: "lorc/trophy", label: "215 Bounties" }, { icon: "lorc/crystal-shine", label: "Win Evolutions" }] },
    }],
  ["set_parry", "rule", "Countering", "lorc/sword-clash",
    "Make a match while a foe winds up to shatter their attack for huge Counter damage!",
    [`Watch the attack bar rise at the bottom of the board. While a foe winds up a strike, making ANY valid match counters it (+${PARRY_RULES.anyParryFlat} base, ×${PARRY_RULES.anyParryMult}) and blasts the enemy back.`, `Hold your match until the glowing gold zone to score a PERFECT COUNTER — exploding for +${PARRY_RULES.perfectParryFlat} base damage (×${PARRY_RULES.perfectParryMult}), +${PARRY_RULES.perfectParryCoins} coins, and charging your evolutions!`],
    {
      demo: { type: "icons", items: [{ icon: "lorc/sword-clash", label: "Any Match Counters" }, { icon: "lorc/shield-reflect", label: "Gold = Perfect!" }, { icon: "lorc/bright-explosion", label: `+${PARRY_RULES.perfectParryFlat} & ×${PARRY_RULES.perfectParryMult} Burst` }] },
      coach: "Foe winding up! Make ANY match to Counter (gold = Perfect)!",
    }],
  ["counter_parry", "rule", "Specific Counters", "lorc/shield-reflect",
    "Match the foe’s counter rule to shatter their attack for massive damage!",
    ["Tougher foes demand a specific Counter Match during their wind-up — such as 3 Orange cards, 3 Circles, or a Rainbow Match.", `Landing the required Counter Match shatters the attack (+${PARRY_RULES.counterParryFlat} base, ×${PARRY_RULES.counterParryMult}) — or hit the golden Perfect zone for a massive +${PARRY_RULES.perfectParryFlat} base & ×${PARRY_RULES.perfectParryMult} explosion!`],
    {
      demo: { type: "icons", items: [{ icon: "lorc/crystal-shine", label: "Read Counter Rule" }, { icon: "lorc/shield-reflect", label: "Match to Counter" }, { icon: "lorc/bright-explosion", label: `+${PARRY_RULES.perfectParryFlat} & ×${PARRY_RULES.perfectParryMult} Gold` }] },
      coach: "Watch the counter rule! Match it to shatter the strike!",
    }],
  ["evo_counter", "feature", "The EVO Counter", "lorc/crystal-shine",
    "Every evolution you pull off raises your EVO Counter by +1 and supercharges your other evolutions!",
    ["At the start of every battle, your EVO Counter begins at 0. Every time any weapon evolves — or powers up again — your EVO Counter climbs by +1 with no upper cap.", "Many evolutions pull straight from your EVO Counter: easier ones add or multiply by it, while harder evolutions square it, cube it, or double and triple your match damage for every EVO!", "Anti-Evo builds can even cash in your EVO Counter or suppress other evolutions to flood the board with Coins, Hearts, Overshields, or permanent Board-Slot Power. Tap the EVO badge anywhere to check how it works!"],
    {
      demo: { type: "icons", items: [{ icon: "lorc/crystal-shine", label: "+1 Each Evolution" }, { icon: "delapouite/sparkles", label: "Powers Evolutions" }, { icon: "lorc/bright-explosion", label: "Uncapped Scaling" }] },
    }],
  ["weapon_swaps", "feature", "Swap Lenses", "lorc/spectacle-lenses",
    "Replace one rule on a weapon cleanly — zero clutter, 100% free to move!",
    [
      "A Swap Lens replaces one existing rule on a weapon — never piling on extra text. For example, Cadence Lens turns \"20% chance per match\" into \"Every 3rd match\" so it fires right on cue with zero luck!",
      "Riskier triggers earn bigger power: Tactical triggers (like Marked cards or Healing) grant +50% Power, and Rare triggers (like Parries or Losing a Heart) grant 2× Power!",
      "Move or remove Lenses 100% free anytime in Camp Armory or Level Preview. Winning a Starfall Summit climb also lets you save a Trophy Blueprint and activate 1 Blueprint in Adventure without using a Lens slot!",
    ],
    {
      enables: "swaps",
      coach: "Swap Lenses replace one weapon rule — zero luck, right on cue!",
      camp: { tab: "armory", label: "Try Swap Lenses in Armory" },
      lessons: [
        {
          title: "Replace, Never Bloat",
          body: [
            "Each Swap Lens replaces one rule on a weapon instead of adding clutter: a random trigger, an evolution goal, or a card trait.",
            "Before: \"20% chance per match to blast nearby cards.\" → After: \"On every 3rd match, blast nearby cards.\" Zero randomness — and 100% free to move between weapons anytime!",
          ],
          demo: {
            type: "icons",
            items: [
              { icon: "lorc/spectacle-lenses", label: "1 Clean Swap" },
              { icon: "delapouite/metronome", label: "20% → Every 3rd" },
              { icon: "delapouite/card-exchange", label: "100% Free Move" },
            ],
          },
        },
        {
          title: "Risk = Bigger Power & Trophy Blueprints",
          body: [
            "Harder triggers pay off bigger! Steady triggers fire at full power, Tactical triggers (Marked cards, Healing) hit at +50% Power, and Rare triggers (Parry, Lose a Heart) unleash 2× Power!",
            "Defeat World 3–5 Bosses and hard challenges to collect all 12 Lenses (World 3 Boss unlocks a 2nd Belt Lens Slot!) — and bring home Trophy Blueprints from Starfall Summit victories!",
          ],
          demo: {
            type: "icons",
            items: [
              { icon: "lorc/shield-reflect", label: "Parry = 2× Power" },
              { icon: "lorc/anvil-impact", label: "Summit Forge" },
              { icon: "lorc/trophy", label: "Trophy Blueprint" },
            ],
          },
        },
      ],
      fightTips: [
        {
          title: "Swap Lenses in Battle",
          text: "Swapped weapons fire on their new rule right on cue — tap any weapon on your belt to inspect its Before → After rule!",
          anchor: "top",
        },
      ],
      demo: {
        type: "icons",
        items: [
          { icon: "delapouite/metronome", label: "20% → Every 3rd" },
          { icon: "lorc/shield-reflect", label: "Risk = 2× Power" },
          { icon: "lorc/trophy", label: "12 Lenses + Blueprints" },
        ],
      },
    }],
];

export const MECHANICS: Record<string, MechanicDef> = Object.fromEntries(
  MECH_ROWS.map(([key, kind, title, icon, tagline, body, extra]) => [
    key,
    { id: extra?.id ?? key, kind, title, tagline, body, icon, ...extra },
  ])
);
Object.defineProperty(MECHANICS, 'weapon_evolutions', { value: MECHANICS.evolutions, enumerable: false });

// Fight tips stay terse — they appear in the small banner during the opening battle.
export const getMechanic = (id: string): MechanicDef => {
  const m = MECHANICS[id];
  if (!m) throw new Error(`Unknown mechanic: ${id}`);
  return m;
};
