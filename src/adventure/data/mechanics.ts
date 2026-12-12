/**
 * Mechanic registry — every level introduces exactly one of these (fighter
 * mechanics are introduced by fighter-trial side branches).
 * The intro card, map badge, field guide, and in-run coach marks are all
 * generated from this table.
 */
import type { MechanicDef } from '../types';

export const MECHANICS: Record<string, MechanicDef> = {
  // ── Rules ──────────────────────────────────────────────────────────────
  set_rule: {
    id: 'set_rule',
    kind: 'rule',
    title: 'How to Match',
    tagline: 'Pick 3 cards where Shape and Color are each all the same, or all different.',
    body: [
      'Pick 3 cards and check Shape, then Color: each must be all the same or all different.',
      'All different shapes = Geo Match. All different colors = Rainbow Match. Both different = All Unique Match!',
      'Never 2 alike and 1 odd (2 orange + 1 blue is not a match). Every match deals damage straight to the enemy!',
    ],
    fightTips: [
      { title: 'Your enemy', text: 'This is Scout Bloop. Every match deals 6 damage to its health bar.', anchor: 'top' },
      { title: 'Check Shape, then Color', text: 'Geo Match (all different shapes), Rainbow Match (all different colors), or All Unique Match (both different) — never 2 alike and 1 odd.', anchor: 'bottom' },
      { title: 'No pressure', text: 'You cannot lose this battle. Fewer mistakes earn more stars.', anchor: 'top' },
    ],
    icon: 'lorc/crossed-swords',
    demo: {
      type: 'set',
      attributes: ['shape', 'color'],
      valid: true,
      caption: 'All orange, and three different shapes: a Geo Match!',
      cards: [
        { shape: 'diamond', color: 'red', number: 1, shading: 'solid' },
        { shape: 'oval', color: 'red', number: 1, shading: 'solid' },
        { shape: 'squiggle', color: 'red', number: 1, shading: 'solid' },
      ],
    },
    lessons: [
      {
        title: 'Check Shape, then Color',
        body: ['Every card starts with two traits: a Shape (triangle, circle, bolt) and a Color (orange, blue, pink).', 'Check Shape by itself, then Color by itself.'],
        demo: {
          type: 'set', attributes: ['shape', 'color'], valid: true, caption: 'Three different shapes, three different colors: an All Unique Match!',
          cards: [
          { shape: 'diamond', color: 'red', number: 1, shading: 'solid' },
          { shape: 'oval', color: 'green', number: 1, shading: 'solid' },
          { shape: 'squiggle', color: 'purple', number: 1, shading: 'solid' },
        ],
        },
      },
      {
        title: 'All the same, or all different',
        body: ['Here all 3 are orange (all the same) and the shapes are a triangle, a circle, and a bolt (all different).', 'Both Shape and Color pass, making a Geo Match that deals damage!'],
        demo: {
          type: 'set', attributes: ['shape', 'color'], valid: true, caption: 'All orange, and three different shapes: Geo Match',
          cards: [
          { shape: 'diamond', color: 'red', number: 1, shading: 'solid' },
          { shape: 'oval', color: 'red', number: 1, shading: 'solid' },
          { shape: 'squiggle', color: 'red', number: 1, shading: 'solid' },
        ],
        },
      },
      {
        title: 'Never two alike and one odd',
        body: ['If 2 cards match on a trait and the 3rd does not, it is not a match.', 'Here 2 are orange and 1 is blue. The shapes are fine, but Color breaks it.'],
        demo: {
          type: 'set', attributes: ['shape', 'color'], valid: false, caption: '2 orange + 1 blue: color breaks it',
          cards: [
          { shape: 'diamond', color: 'red', number: 1, shading: 'solid' },
          { shape: 'oval', color: 'red', number: 1, shading: 'solid' },
          { shape: 'squiggle', color: 'green', number: 1, shading: 'solid' },
        ],
        },
      },
    ],
    quiz: [
      {
        attributes: ['shape', 'color'],
        cards: [
          { shape: 'oval', color: 'green', number: 1, shading: 'solid' },
          { shape: 'oval', color: 'red', number: 1, shading: 'solid' },
          { shape: 'oval', color: 'purple', number: 1, shading: 'solid' },
        ],
        explain: 'Shape is all the same (circles) and Color is all different — a Rainbow Match! Both pass!',
      },
      {
        attributes: ['shape', 'color'],
        cards: [
          { shape: 'diamond', color: 'purple', number: 1, shading: 'solid' },
          { shape: 'diamond', color: 'green', number: 1, shading: 'solid' },
          { shape: 'squiggle', color: 'purple', number: 1, shading: 'solid' },
        ],
        explain: 'Two triangles and one bolt: Shape fails. Two pink and one blue: Color fails too.',
      },
      {
        attributes: ['shape', 'color'],
        cards: [
          { shape: 'squiggle', color: 'red', number: 1, shading: 'solid' },
          { shape: 'diamond', color: 'green', number: 1, shading: 'solid' },
          { shape: 'oval', color: 'purple', number: 1, shading: 'solid' },
        ],
        explain: 'All different shapes and all different colors — an All Unique Match! Both pass!',
      },
    ],
  },
  hearts: {
    id: 'hearts',
    kind: 'feature',
    enables: 'hearts',
    title: 'Hearts',
    tagline: '3 Hearts each battle — wrong matches cost 1 Heart.',
    coach: '2 alike + 1 odd breaks it. Wrong matches now cost 1 Heart!',
    body: [
      'Your 3 Hearts refill to full before every fight. A wrong match costs 1 Heart, and running out ends the attempt.',
      'Your Blast Powder and Snowball trigger automatically when you match — play cleanly to grow Snowball and earn all 3 stars!',
    ],
    fightTips: [
      { title: 'Hearts, Blast Powder & Snowball', text: 'You start with 3 Hearts (they refill every battle). Blast Powder and Snowball trigger automatically when you match.', anchor: 'top' },
      { title: 'All-Orange & Clean Streaks', text: 'Make 2 all-orange matches and 4 clean matches in a row to grow Snowball and earn extra stars.', anchor: 'bottom' },
    ],
    icon: 'lorc/shining-heart',
    demo: {
      type: 'set',
      attributes: ['shape', 'color'],
      valid: false,
      caption: '2 orange + 1 blue: not a match (−1 Heart)',
      cards: [
        { shape: 'diamond', color: 'red', number: 1, shading: 'solid' },
        { shape: 'oval', color: 'red', number: 1, shading: 'solid' },
        { shape: 'squiggle', color: 'green', number: 1, shading: 'solid' },
      ],
    },
  },
  all_different: {
    id: 'all_different',
    kind: 'rule',
    title: 'All Unique Match',
    tagline: 'Every active trait different — a bold high-skill match!',
    coach: 'All Unique Match: 3 different shapes AND 3 different colors!',
    body: [
      'When every active trait on your 3 cards is all different (triangle, circle, bolt in orange, blue, pink), you score an All Unique Match!',
      'Make 2 All Unique Matches in this fight to complete an Optional Challenge!',
    ],
    fightTips: [
      { title: 'All Unique Matches', text: 'Pick 3 cards with 3 different shapes AND 3 different colors — make 2 All Unique Matches for an extra Star!', anchor: 'bottom' },
    ],
    icon: 'delapouite/sparkles',
    demo: {
      type: 'set',
      attributes: ['shape', 'color'],
      valid: true,
      caption: 'Three different shapes, three different colors: All Unique Match!',
      cards: [
        { shape: 'diamond', color: 'red', number: 1, shading: 'solid' },
        { shape: 'oval', color: 'green', number: 1, shading: 'solid' },
        { shape: 'squiggle', color: 'purple', number: 1, shading: 'solid' },
      ],
    },
  },
  attr_number: {
    id: 'attr_number',
    kind: 'rule',
    title: 'New Trait: Number',
    tagline: 'Cards now show 1, 2, or 3 shapes — all different numbers make an Ascending Match!',
    coach: 'Check Color, Shape & Number: all same, or 1-2-3 Ascending!',
    body: [
      'Cards now have 3 traits: Color, Shape, and Number (1, 2, or 3 shapes per card). The board also grows to 12 cards so there are plenty of matches!',
      'For all three traits, your 3 cards must be all the same or all different. Three cards with 1, 2, and 3 shapes make an Ascending Match!',
      'Make 2 Ascending Matches (1-2-3) to earn an extra Star!',
    ],
    fightTips: [
      { title: 'Check all 3 traits', text: 'Color, Shape, and Number must each be all the same or all different. Make 2 Ascending Matches (1-2-3) for an extra Star!', anchor: 'bottom' },
    ],
    icon: 'lorc/cycle',
    demo: {
      type: 'set',
      attributes: ['shape', 'color', 'number'],
      valid: true,
      caption: 'All circles, all different colors, and 1-2-3: Ascending & Rainbow Match!',
      cards: [
        { shape: 'oval', color: 'red', number: 1, shading: 'solid' },
        { shape: 'oval', color: 'green', number: 2, shading: 'solid' },
        { shape: 'oval', color: 'purple', number: 3, shading: 'solid' },
      ],
    },
    quiz: [
      {
        attributes: ['shape', 'color', 'number'],
        cards: [
          { shape: 'diamond', color: 'red', number: 2, shading: 'solid' },
          { shape: 'diamond', color: 'purple', number: 2, shading: 'solid' },
          { shape: 'diamond', color: 'green', number: 3, shading: 'solid' },
        ],
        explain: 'Shape and Color pass, but the numbers are 2, 2, and 3. Two alike and one odd breaks the match.',
      },
      {
        attributes: ['shape', 'color', 'number'],
        cards: [
          { shape: 'squiggle', color: 'purple', number: 1, shading: 'solid' },
          { shape: 'squiggle', color: 'purple', number: 2, shading: 'solid' },
          { shape: 'squiggle', color: 'purple', number: 3, shading: 'solid' },
        ],
        explain: 'Same shape, same color, and 1, 2, 3 are all different — an Ascending Match! All three traits pass!',
      },
    ],
  },
  big_hits: {
    id: 'big_hits',
    kind: 'feature',
    title: 'Big Hits',
    tagline: 'Combine your fighter ability and weapons to land a huge hit.',
    coach: 'Tough hide! Land one big hit: 12 or more.',
    camp: { tab: 'armory', label: 'Tune your weapons at Camp' },
    body: [
      'Stack your fighter ability with your Weapon Belt to land big hits.',
      'Land one hit of 12 or more to earn an extra Star!',
    ],
    lessons: [
      {
        title: 'Build a big hit',
        body: ['Toot-Quill has thick skin. Land a single match that deals 12 or more for an extra Challenge Star!', 'Pair Tabby’s Scrappy claws or Sly Fox’s Combo with Rainbow Charm or Snowball, then come back swinging.'],
        demo: { type: 'icons', items: [{ icon: 'lorc/cat', label: 'Scrappy' }, { icon: 'caro-asercion/fox', label: 'Combo' }, { icon: 'lorc/fist', label: '12+ in one match' }] },
      },
    ],
    fightTips: [
      { title: 'Hit hard once', text: 'Land a single match that deals 12 or more. Rainbow Charm, Combo, and your weapons all stack.', anchor: 'top' },
    ],
    icon: 'lorc/fist',
    demo: { type: 'icons', items: [{ icon: 'lorc/cat', label: 'Fighter ability' }, { icon: 'lorc/gems', label: 'Weapon belt' }, { icon: 'lorc/fist', label: 'Hit harder' }] },
  },
  power_cards: {
    id: 'power_cards',
    kind: 'feature',
    enables: 'power',
    title: 'Power & Holo Cards',
    tagline: 'Power Cards (+5) and Holo Cards (+4 & ×1.2) hit much harder.',
    coach: 'Power (+5) and Holo cards hit huge. Grab them!',
    body: [
      'Match a Power Card (+5 base damage) or a shimmering Holo Card (+4 base damage & ×1.2 multiplier) to supercharge your match!',
      'Match 4 Power, Holo, or Gold cards for an extra Challenge Star!',
    ],
    fightTips: [
      { title: 'Power & Holo Cards', text: 'Look for Power Cards (+5) and shimmering Holo Cards (+4 & ×1.2) in the corner of cards — they make any match hit way harder.', anchor: 'bottom' },
      { title: 'Bonus hunter', text: 'Match 4 Power, Holo, or Gold cards for an extra Challenge Star!', anchor: 'top' },
    ],
    icon: 'lorc/fist',
    demo: {
      type: 'set',
      attributes: ['shape', 'color', 'number'],
      valid: true,
      caption: 'Match with a +5 Power Card: 6 + 5 = 11 base damage',
      cards: [
        { shape: 'squiggle', color: 'purple', number: 1, shading: 'solid', modifiers: { bonusPoints: 5 } },
        { shape: 'squiggle', color: 'purple', number: 2, shading: 'solid' },
        { shape: 'squiggle', color: 'purple', number: 3, shading: 'solid' },
      ],
    },
  },
  charm: {
    id: 'charm',
    kind: 'feature',
    title: 'Weapon Belt',
    tagline: 'You keep every weapon you unlock! Bring up to 3 into battle — they trigger automatically.',
    coach: 'Your weapons trigger automatically when you match!',
    body: [
      'You keep every weapon you unlock! Bring up to 3 on your Weapon Belt — they trigger automatically whenever you match.',
      'Swap which weapons you carry anytime before battle or at Camp. Boss victories later expand your belt even further.',
    ],
    fightTips: [
      { title: 'Weapons trigger automatically', text: 'No extra buttons to press — your equipped weapons fire on their own when you match.', anchor: 'bottom' },
    ],
    icon: 'lorc/gems',
    demo: { type: 'icons', items: [{ icon: 'lorc/gems', label: 'Keep forever' }, { icon: 'lorc/gear-hammer', label: 'Bring 3' }, { icon: 'lorc/crossed-swords', label: 'Auto-triggers' }] },
  },
  rainbow: {
    id: 'rainbow',
    kind: 'rule',
    title: 'Rainbow Matches',
    tagline: 'All three colors different (orange, blue, pink) — that is all it takes!',
    coach: 'Three different colors = a Rainbow Match!',
    body: [
      'Any match with all three different colors (orange, blue, pink) is a Rainbow Match!',
      'Match 3 different colors (orange, blue, pink) to score a Rainbow Match! Land 2 Rainbow Matches for an extra Star — and unlock Rainbow Charm to supercharge them!',
    ],
    fightTips: [
      { title: 'Hunt for Rainbow Matches', text: 'Match 3 different colors (orange, blue, pink). Equip Rainbow Charm to supercharge every Rainbow Match!', anchor: 'bottom' },
    ],
    icon: 'lorc/rainbow-star',
    demo: {
      type: 'set',
      attributes: ['shape', 'color', 'number'],
      valid: true,
      caption: 'Three different colors: a Rainbow Match!',
      cards: [
        { shape: 'diamond', color: 'red', number: 1, shading: 'solid' },
        { shape: 'oval', color: 'green', number: 2, shading: 'solid' },
        { shape: 'squiggle', color: 'purple', number: 3, shading: 'solid' },
      ],
    },
    coachMark: { on: 'rainbow', text: 'Rainbow Match! Three different colors!' },
  },
  time_bombs: {
    id: 'time_bombs',
    kind: 'rule',
    title: 'Time Bombs',
    tagline: 'Match the fused card before it blows.',
    coach: 'See the fuse? Use that card in a match, fast!',
    body: [
      'Use the ticking card in a match before its fuse reaches 0 to defuse it.',
      'A bomb that goes off costs 1 heart.',
    ],
    fightTips: [
      { title: 'Build around the bomb', text: 'Find a match that INCLUDES the bomb card. Defuse 3 bombs for an extra Challenge Star!', anchor: 'bottom' },
    ],
    icon: 'lorc/time-bomb',
    demo: {
      type: 'set',
      attributes: ['shape', 'color', 'number'],
      valid: true,
      caption: 'Use the fused card in a match to defuse it',
      cards: [
        { shape: 'diamond', color: 'green', number: 2, shading: 'solid', modifiers: { hasCountdown: true, countdownTimer: 9 } },
        { shape: 'oval', color: 'green', number: 2, shading: 'solid' },
        { shape: 'squiggle', color: 'green', number: 2, shading: 'solid' },
      ],
    },
  },
  coins: {
    id: 'coins',
    kind: 'feature',
    enables: 'coins',
    title: 'Coin Drops',
    tagline: 'Matches drop coins now. Gold +3¢ cards pay extra.',
    coach: 'Matches drop coins now. Gold +3¢ cards pay extra!',
    body: [
      'Every match drops coins now, and Gold +3¢ cards pay extra whenever you match them.',
      'Spend coins at Camp on Workshop upgrades and weapon tuning — every coin refunds 100% anytime.',
    ],
    fightTips: [
      { title: 'Coin drops', text: 'Gold +3¢ cards drop extra coins when matched. Your coin total is up here.', anchor: 'top' },
    ],
    icon: 'lorc/crown-coin',
    demo: {
      type: 'set',
      attributes: ['shape', 'color', 'number'],
      valid: true,
      caption: 'Gold cards pay +3 coins when matched',
      cards: [
        { shape: 'diamond', color: 'green', number: 2, shading: 'solid', modifiers: { bonusMoney: 3 } },
        { shape: 'diamond', color: 'green', number: 1, shading: 'solid' },
        { shape: 'diamond', color: 'green', number: 3, shading: 'solid' },
      ],
    },
  },
  golden_mole: {
    id: 'golden_mole',
    kind: 'threat',
    title: 'Bling-Digger',
    tagline: 'Gleaming +2¢ cards pop up — chain clean matches to scoop them all!',
    coach: 'Gleaming +2¢ cards! Chain clean matches without a slip!',
    body: [
      'Bling-Digger digs up gleaming +2¢ bonus cards across the board as you play.',
      'Keep a 4-match Clean Streak without mistakes to pocket every extra coin and earn a Challenge Star!',
    ],
    fightTips: [
      { title: 'Bling-Digger & Clean Streak', text: 'Match gleaming +2¢ cards for bonus coins, and chain 4 clean matches without mistakes for an extra Star!', anchor: 'top' },
    ],
    icon: 'caro-asercion/mole',
    demo: {
      type: 'icons',
      items: [
        { icon: 'caro-asercion/mole', label: 'Bling-Digger' },
        { icon: 'lorc/crown-coin', label: '+2¢ Gleam' },
        { icon: 'lorc/flat-star', label: 'Clean Streak' },
      ],
    },
  },
  timer: {
    id: 'timer',
    kind: 'rule',
    title: 'The Clock',
    tagline: 'Defeat the enemy before the clock hits zero.',
    coach: 'No move limit. Beat the enemy before time runs out!',
    body: [
      'This level has a clock and no move limit.',
      'Defeat the enemy before the clock runs out to clear the stage, and complete Optional Challenges for extra Stars!',
    ],
    fightTips: [
      { title: 'The clock', text: 'No move limit this time — defeat the enemy before time runs out, and check Optional Challenges for extra Stars!', anchor: 'top' },
    ],
    icon: 'lorc/stopwatch',
    demo: { type: 'icons', items: [{ icon: 'lorc/stopwatch', label: 'Beat the clock' }, { icon: 'lorc/crossed-swords', label: 'Defeat Foe = Clear' }, { icon: 'lorc/flat-star', label: 'Challenges = ★' }] },
  },
  snares: {
    id: 'snares',
    kind: 'rule',
    title: 'Snares',
    tagline: 'Leave the snared card. Match the one it points at.',
    coach: 'Leave the snared card. Match where its arrow points.',
    body: [
      'A snared card shows an arrow in its corner, pointing at a neighbor.',
      'Matching the snared card itself still scores, but costs a heart. Match the card its arrow points at instead to defuse the snare for +8 base damage.',
    ],
    fightTips: [
      { title: 'Follow the arrow', text: 'An arrow in a card\'s corner? Leave that card alone and use the card it points at. Defuse 4 snares for extra Challenge Stars!', anchor: 'bottom' },
    ],
    icon: 'lorc/wolf-trap',
    demo: { type: 'icons', items: [{ icon: 'lorc/wolf-trap', label: 'Snared: −1 ♥' }, { icon: 'delapouite/plain-arrow', label: 'Points at…' }, { icon: 'lorc/flat-star', label: 'Defuse: +8' }] },
  },
  triple_card: {
    id: 'triple_card',
    kind: 'threat',
    title: 'Armored Card',
    tagline: 'One card takes 3 matches to break.',
    coach: 'The armored card takes 3 matches to crack.',
    body: [
      'Commander Clank-Dome hides behind an armored card. It stays on the board until you\'ve used it in three matches.',
      'Lasers and blasts chip off a plate too. Break the armor to earn Challenge Stars!',
    ],
    icon: 'lorc/turtle-shell',
    demo: {
      type: 'set',
      attributes: ['shape', 'color', 'number'],
      valid: true,
      caption: 'The armored card loses one plate per match',
      cards: [
        { shape: 'oval', color: 'purple', number: 3, shading: 'solid', modifiers: { health: 3 } },
        { shape: 'diamond', color: 'purple', number: 2, shading: 'solid' },
        { shape: 'squiggle', color: 'purple', number: 1, shading: 'solid' },
      ],
    },
    coachMark: { on: 'triple', text: 'Armored card! Use it in 3 matches to break it.' },
  },
  hints: {
    id: 'hints',
    kind: 'feature',
    enables: 'hints',
    title: 'Hints',
    tagline: 'Stuck? Tap the bulb to reveal a match.',
    coach: 'Stuck? Tap the bulb. It lights up a match.',
    body: [
      'You now carry hints. Tap the light bulb to reveal a match on the board.',
      'Inspector Shush-Lens shuts down stuck nudges, so this time the bulb is all yours. Spend 2 hints for a Challenge Star!',
      'Crystal Orb and Seeker Lens keep you stocked.',
    ],
    fightTips: [
      { title: 'Hints', text: 'Tap the yellow bulb to light up a match. Spend 2 hints in this fight for an extra Challenge Star!', anchor: 'top' },
    ],
    icon: 'lorc/light-bulb',
    demo: { type: 'icons', items: [{ icon: 'lorc/light-bulb', label: 'Reveal a match' }, { icon: 'lorc/floating-crystal', label: 'Hold more' }] },
    coachMark: { on: 'hint', text: 'Those glowing cards make a match. Tap them!' },
  },
  duds: {
    id: 'duds',
    kind: 'threat',
    title: 'Duds',
    tagline: 'Junk cards that can\'t be matched.',
    body: ['Junk-Worm leaves duds on the board. Dud cards can\'t be used in matches.', 'Blasts, fire and lasers clear them. Trigger 3 explosions for an extra Challenge Star!'],
    fightTips: [{ title: 'Blow up the junk', text: 'Equip Blast Powder: every explosion clears junk and powers your Burn & Blast challenges!', anchor: 'bottom' }],
    icon: 'lorc/cross-mark',
    demo: {
      type: 'set', attributes: ['shape', 'color', 'number'], valid: false, caption: 'Dud cards can\'t be selected',
      cards: [
        { shape: 'oval', color: 'red', number: 1, shading: 'solid', modifiers: { isDud: true } },
        { shape: 'diamond', color: 'green', number: 2, shading: 'solid' },
        { shape: 'squiggle', color: 'purple', number: 3, shading: 'solid' },
      ],
    },
    coachMark: { on: 'dud', text: 'A dud appeared. It can\'t be matched, so ignore it.' },
  },
  face_down: {
    id: 'face_down',
    kind: 'threat',
    title: 'Face-Down Cards',
    tagline: 'Hidden cards flip when you make matches.',
    body: ['Hoot-Beam turns cards face-down. You can\'t pick them until they flip.', 'Each match you make has a good chance to flip them back up.'],
    icon: 'caro-asercion/barn-owl',
    demo: {
      type: 'set', attributes: ['shape', 'color', 'number'], valid: false, caption: 'Make matches to flip hidden cards',
      cards: [
        { shape: 'oval', color: 'red', number: 1, shading: 'solid', modifiers: { isFaceDown: true } },
        { shape: 'oval', color: 'red', number: 2, shading: 'solid' },
        { shape: 'oval', color: 'red', number: 3, shading: 'solid' },
      ],
    },
    coachMark: { on: 'face_down', text: 'Hidden card! Make any match to flip it back over.' },
  },
  graces: {
    id: 'graces',
    kind: 'feature',
    enables: 'graces',
    title: 'Graces',
    tagline: 'Off by one trait? A Grace saves your heart and refreshes those 3 cards.',
    coach: 'Off by 1 trait? A Grace saves your heart & refreshes the cards!',
    body: [
      'A Grace forgives a 1-trait near-miss, saves your heart, and refreshes those 3 cards (no match damage unless a Grace weapon strikes back).',
      'Two or more wrong traits still cost a heart.',
      'Equip counter-punch weapons like Second Chance or Grace Conduit to keep Graces stocked and retaliate on near-misses.',
    ],
    fightTips: [
      { title: 'Graces', text: 'The clover shows your Graces. A Grace forgives a 1-trait near-miss, saves your heart, and refreshes those 3 cards (no match damage unless a Grace weapon strikes back).', anchor: 'top' },
    ],
    icon: 'lorc/clover',
    demo: {
      type: 'set', attributes: ['shape', 'color', 'number'], valid: false, caption: 'Only number is wrong → Grace saves your heart & cycles those 3 cards',
      cards: [
        { shape: 'oval', color: 'red', number: 1, shading: 'solid' },
        { shape: 'diamond', color: 'red', number: 1, shading: 'solid' },
        { shape: 'squiggle', color: 'red', number: 2, shading: 'solid' },
      ],
    },
    coachMark: { on: 'grace', text: 'Grace save! Heart spared and those 3 cards refreshed.' },
  },
  dam_breaker: {
    id: 'dam_breaker',
    kind: 'feature',
    title: 'Surge Mastery',
    tagline: 'Ride Trait Surges for a massive ×4 burst.',
    body: [
      'Dam-Bot Chomp brings a sturdy health bar to Ember Canyon — when a Surge adds an extra board feature, every hit leaps by ×4!',
      'Stack your 5-weapon belt, Evolutions, and Tactical Parries, and land 2 matches during Surges for Challenge Stars!',
    ],
    fightTips: [
      { title: 'Ride the Surge', text: 'Wait for the Surge (+1 Feature · ×4 damage) and score 2 Surge Matches to crack Dam-Bot Chomp for Challenge Stars!', anchor: 'top' },
    ],
    icon: 'delapouite/beaver',
    demo: { type: 'icons', items: [{ icon: 'lorc/spark-spirit', label: 'Trait Surge ×4' }, { icon: 'lorc/flat-star', label: '2 Surge Matches' }] },
  },
  high_stakes: {
    id: 'high_stakes',
    kind: 'threat',
    title: 'Double or Nothing',
    tagline: 'Every hit doubles both ways — and grace & time gear weaken.',
    body: [
      'Gamble-Imp Krax doubles every hit — your matches hit twice as hard, and mistakes cost 2 hearts.',
      'Grace and time weapons work 55% less often here. Stack Evolutions, Shading Surge, and Synergy to unleash massive single-match hits!',
    ],
    fightTips: [
      { title: 'One huge match', text: 'Gamble-Imp Krax doubles every hit, both ways. Stack your belt to unleash a huge hit for Challenge Stars!', anchor: 'top' },
    ],
    icon: 'lorc/imp',
    demo: { type: 'icons', items: [{ icon: 'lorc/crossed-swords', label: '×2 hit' }, { icon: 'lorc/broken-heart', label: '×2 hurt' }, { icon: 'lorc/hourglass', label: 'Time & Grace −55%' }] },
  },
  countdown: {
    id: 'countdown',
    kind: 'threat',
    title: 'Countdown Card',
    tagline: 'Match it before it hits zero.',
    body: ['Viper-Clock plants a countdown card. Use it in a match before the timer hits zero, or lose a heart.'],
    icon: 'lorc/stopwatch',
    demo: {
      type: 'set', attributes: ['shape', 'color', 'number'], valid: true, caption: 'Use it before the countdown ends',
      cards: [
        { shape: 'squiggle', color: 'green', number: 2, shading: 'solid', modifiers: { hasCountdown: true, countdownTimer: 9 } },
        { shape: 'squiggle', color: 'red', number: 2, shading: 'solid' },
        { shape: 'squiggle', color: 'purple', number: 2, shading: 'solid' },
      ],
    },
    coachMark: { on: 'countdown', text: 'Countdown card! Match it before it reaches zero.' },
  },
  shuffle: {
    id: 'shuffle',
    kind: 'threat',
    title: 'Shuffle',
    tagline: 'The board rearranges itself.',
    body: ['Honk-Vortex flaps around and shuffles where the cards sit every 60 seconds.', 'The cards themselves stay the same. Only their spots change.'],
    icon: 'lorc/swan',
    demo: { type: 'icons', items: [{ icon: 'lorc/cycle', label: 'Every 60s' }] },
    coachMark: { on: 'shuffle', text: 'Shuffled! Same cards, new spots.' },
  },
  bombs: {
    id: 'bombs',
    kind: 'threat',
    title: 'Bombs',
    tagline: 'Defuse a bomb by matching it.',
    body: ['Dr. Web-Plunger wires a bomb card. Match it before the fuse runs out, or it explodes and takes a heart.'],
    icon: 'lorc/time-bomb',
    demo: {
      type: 'set', attributes: ['shape', 'color', 'number'], valid: true, caption: 'Match the bomb to defuse it',
      cards: [
        { shape: 'diamond', color: 'purple', number: 1, shading: 'solid', modifiers: { hasBomb: true, bombTimer: 10 } },
        { shape: 'diamond', color: 'purple', number: 2, shading: 'solid' },
        { shape: 'diamond', color: 'purple', number: 3, shading: 'solid' },
      ],
    },
    coachMark: { on: 'bomb', text: 'Bomb! Use it in a match to defuse it.' },
  },
  attr_shading: {
    id: 'attr_shading',
    kind: 'rule',
    title: 'Shading & Surges',
    tagline: 'Each extra card trait scales every hit by ×4 — and Surges add one more!',
    body: [
      'Shading introduces solid, striped, and open fills — and foes across Ember Canyon onward can mix any combination from 1 to 4 traits.',
      'When a Surge hits, an extra trait switches on for 15 seconds: every match and weapon hit during it leaps by ×4!',
      'Watch the surge bar above the board. Line up a big base-damage match, Evolution, or Holo card and unleash it during the Surge.',
    ],
    fightTips: [
      { title: 'The surge bar', text: 'The pink bar above the board fills up toward the next Surge. When it starts, an extra trait counts and every hit jumps ×4 for 15 seconds!', anchor: 'top' },
    ],
    icon: 'lorc/stone-block',
    demo: {
      type: 'set', attributes: ['shape', 'color', 'number', 'shading'], valid: true, caption: 'During a surge, shading counts too: solid, striped, open → all different',
      cards: [
        { shape: 'oval', color: 'green', number: 2, shading: 'solid' },
        { shape: 'oval', color: 'green', number: 2, shading: 'striped' },
        { shape: 'oval', color: 'green', number: 2, shading: 'open' },
      ],
    },
    quiz: [
      {
        attributes: ['shape', 'color', 'number', 'shading'],
        cards: [
          { shape: 'diamond', color: 'red', number: 1, shading: 'solid' },
          { shape: 'oval', color: 'green', number: 2, shading: 'solid' },
          { shape: 'squiggle', color: 'purple', number: 3, shading: 'striped' },
        ],
        explain: 'Shape, color and number are all different, but during a surge shading is solid, solid, striped. That breaks it.',
      },
      {
        attributes: ['shape', 'color', 'number', 'shading'],
        cards: [
          { shape: 'diamond', color: 'red', number: 2, shading: 'striped' },
          { shape: 'diamond', color: 'green', number: 2, shading: 'striped' },
          { shape: 'diamond', color: 'purple', number: 2, shading: 'striped' },
        ],
        explain: 'Shape, number and shading are all the same, and color is all different. Every trait passes.',
      },
    ],
    coachMark: { on: 'surge_start', text: 'TRAIT SURGE! +1 Trait active — every hit deals ×4! Find one fast!' },
  },
  charm_slots: {
    id: 'charm_slots',
    kind: 'feature',
    title: 'Weapon Slots',
    tagline: '3 slots to start, 4 after World 1, 5 after World 2 — build a Synergy belt!',
    body: [
      'Start with 3 weapon slots. Defeat World 1 Boss (1-10) for your 4th slot, World 2 Boss (2-10) for your 5th slot, plus an optional 6th slot in the Camp Workshop.',
      'Jammer-Zix halves three kinds of weapon at random, so spread your belt across synergistic jobs instead of stacking one trick.',
      'Check Optional Challenges on the Briefing — you can even toggle Compact Belt for extra Stars!',
    ],
    fightTips: [
      { title: 'Spread out', text: 'Blasts, fire, lasers, heals, coins, time: set off 3 different kinds to beat the Saboteur\'s challenge.', anchor: 'top' },
    ],
    icon: 'lorc/belt-buckles',
    demo: { type: 'icons', items: [{ icon: 'lorc/belt-buckles', label: 'W1 Boss: 4th' }, { icon: 'lorc/belt-buckles', label: 'W2 Boss: 5th' }, { icon: 'lorc/gear-hammer', label: 'Workshop: 6th' }] },
  },
  waves: {
    id: 'waves',
    kind: 'rule',
    title: 'Waves',
    tagline: 'Several foes, one after another.',
    body: ['The ants come in waves. Beat one and the next marches in.', 'Open every wave with your biggest match: Rally Horn adds massive damage to it!'],
    fightTips: [
      { title: 'Waves', text: 'Three foes in a row — the clock pauses briefly as each wave steps up.', anchor: 'top' },
    ],
    icon: 'delapouite/ant',
    demo: { type: 'icons', items: [{ icon: 'delapouite/ant', label: 'Wave 1' }, { icon: 'delapouite/ant', label: 'Wave 2' }, { icon: 'delapouite/ant', label: 'Wave 3' }] },
    coachMark: { on: 'wave', text: 'Next wave incoming!' },
  },
  coin_rush: {
    id: 'coin_rush',
    kind: 'rule',
    title: 'Coin Rush',
    tagline: 'Three waves, extra coins for Camp.',
    body: [
      'The hyena pack hits in three fast waves — beat one and the next leaps straight in, with extra coins on every match and star for your Camp Workshop.',
      'Beat all three hyenas fast with plenty of seconds left on the clock to score extra Challenge Stars!',
    ],
    icon: 'delapouite/coins-pile',
    demo: {
      type: 'icons',
      items: [
        { icon: 'caro-asercion/hyena-head', label: '3 Waves' },
        { icon: 'delapouite/coins-pile', label: 'Extra coins' },
        { icon: 'lorc/stopwatch', label: '25s+ left' },
      ],
    },
  },
  card_removal: {
    id: 'card_removal',
    kind: 'threat',
    title: 'Burrowing',
    tagline: 'Cards vanish from the board.',
    body: ['Tunnel-Bore steals a card every 20 seconds and doesn\'t replace it. Fewer cards means fewer matches, so work fast.'],
    icon: 'caro-asercion/mole',
    demo: { type: 'icons', items: [{ icon: 'caro-asercion/mole', label: '−1 card / 20s' }] },
    coachMark: { on: 'card_removed', text: 'A card was stolen! The board shrinks.' },
  },
  attr_shift: {
    id: 'attr_shift',
    kind: 'threat',
    title: 'Shifting Cards',
    tagline: 'Cards change a trait over time.',
    body: ['Chroma-Disco changes one trait on random cards every 20 seconds.', 'The match you spotted a moment ago might be gone. Grab matches fast.'],
    icon: 'darkzaitzev/chameleon-glyph',
    demo: { type: 'icons', items: [{ icon: 'darkzaitzev/chameleon-glyph', label: 'Traits shift' }] },
    coachMark: { on: 'attr_shift', text: 'Cards shifted! Look again.' },
  },
  time_steal: {
    id: 'time_steal',
    kind: 'threat',
    title: 'Time Thief',
    tagline: 'Each match costs 5 seconds.',
    body: ['Chrono-Crow takes 5 seconds off the clock every time you match. Make every match count. Rainbows hit harder.'],
    icon: 'lorc/raven',
    demo: { type: 'icons', items: [{ icon: 'lorc/raven', label: '−5s / match' }] },
    coachMark: { on: 'time_stolen', text: 'The raven stole 5 seconds!' },
  },
  regen: {
    id: 'regen',
    kind: 'threat',
    title: 'Regeneration',
    tagline: 'The foe heals over time.',
    body: ['Orbit-Vulture heals 1 health every 10 seconds. Keep up the pressure!', 'Out-damage the healing with blasts and explosions to crush its Challenge Stars!'],
    icon: 'lorc/vulture',
    demo: { type: 'icons', items: [{ icon: 'lorc/heart-bottle', label: '+1 HP / 10s' }] },
    coachMark: { on: 'regen', text: 'The foe is healing. Keep the pressure on!' },
  },
  inactivity: {
    id: 'inactivity',
    kind: 'threat',
    title: 'Restless Foe',
    tagline: 'Dawdle and you get hit.',
    body: ['DJ Ram-Toaster charges if you go 35 seconds without a match. Watch the bar under its portrait.'],
    icon: 'caro-asercion/boar',
    demo: { type: 'icons', items: [{ icon: 'lorc/stopwatch', label: '35s idle → −1 ♥' }] },
    coachMark: { on: 'inactivity', text: 'The boar charged! Keep matching to hold it off.' },
  },
  surge_stack: {
    id: 'surge_stack',
    kind: 'rule',
    title: 'Ride the Wave',
    tagline: 'Big base damage + multipliers skyrocket ×4 during a Surge.',
    body: [
      'Each extra active card feature scales every hit by ×4 — multiplying every Synergy hook, active Evolution, Holo card (+4 & ×1.2), and primed multiplier.',
      'Build up base damage and Synergy stacks before the Surge, then unleash them when the extra feature turns on for a massive ×4 burst.',
      'Unleash a mega-surge burst to topple the boss and sweep its Optional Challenges!',
    ],
    fightTips: [
      { title: 'Save your burst', text: 'Hold a primed multiplier, Holo card, or Evolution burst until the surge bar turns pink, then fire your match for ×4 damage!', anchor: 'top' },
    ],
    icon: 'lorc/big-wave',
    demo: { type: 'icons', items: [{ icon: 'lorc/fist', label: 'Stack Base' }, { icon: 'lorc/stone-block', label: '+1 Trait · ×4' }, { icon: 'lorc/big-wave', label: 'Big Surge!' }] },
  },
  fast_timer: {
    id: 'fast_timer',
    kind: 'threat',
    title: 'Hasty Clock',
    tagline: 'Time runs 20% faster.',
    body: ['Hyper-Buzz makes the clock run 20% faster, but every match hits 20% harder.'],
    icon: 'lorc/bee',
    demo: { type: 'icons', items: [{ icon: 'lorc/stopwatch', label: '×1.2 speed' }] },
  },
  double_damage: {
    id: 'double_damage',
    kind: 'threat',
    title: 'Glass Cannon',
    tagline: 'Mistakes hurt double. Matches hit double.',
    body: ['Sting-Lotus raises the stakes. Mistakes cost 2 hearts, but every match does double damage.'],
    icon: 'lorc/scorpion',
    demo: { type: 'icons', items: [{ icon: 'lorc/broken-heart', label: '×2 hurt' }, { icon: 'lorc/crossed-swords', label: '×2 hit' }] },
  },
  invalid_punish: {
    id: 'invalid_punish',
    kind: 'threat',
    title: 'Punishment',
    tagline: 'Mistakes also destroy 2 more cards.',
    body: ['Magistrate Frost-Mind takes 2 extra cards off the board after every mistake. They don\'t come back.'],
    icon: 'delapouite/ermine',
    demo: { type: 'icons', items: [{ icon: 'lorc/cross-mark', label: 'Mistake → −2 cards' }] },
  },
  final_boss: {
    id: 'final_boss',
    kind: 'threat',
    title: 'All the Brains',
    tagline: 'Links 3 Synapse cards & audits repeated match patterns — switch patterns to outsmart!',
    body: [
      'Every 20 seconds, All the Brains links 3 cards with Synapse Chains. Clear all 3 to trigger Brain-Melt Overload (×2.5 damage + 6s Stagger) before they jolt you for −1 ♥!',
      'Repeating the same match pattern back-to-back dampens damage (×0.75); switching patterns scores ×1.25 Outsmart.',
    ],
    icon: 'lorc/brain',
    demo: { type: 'icons', items: [{ icon: 'lorc/brain', label: 'Synapse ×2.5' }, { icon: 'delapouite/sparkles', label: 'Switch ×1.25' }] },
  },
  final_boss_hydra: {
    id: 'final_boss_hydra',
    kind: 'threat',
    title: 'Nebula Tri-Hydra',
    tagline: 'Three cosmic heads in sequence — shifting traits, 12s Nebula Bombs & 4-Trait Surge!',
    body: [
      'Head I shifts card traits & ticks 14s countdowns. Head II plants 12s Nebula Bombs with rapid 1-2-3 Parries. Head III ignites 4-Trait Shading Surge & All-Unique Hydra Apocalypse!',
      'Defeat all 3 cosmic heads before the clock runs out — and check Briefing for legendary 5★ Overlord challenges!',
    ],
    icon: 'lorc/hydra',
    demo: { type: 'icons', items: [{ icon: 'lorc/hydra', label: '3 Cosmic Heads' }, { icon: 'lorc/time-bomb', label: '12s Bombs' }] },
  },
  final_boss_chrono: {
    id: 'final_boss_chrono',
    kind: 'threat',
    title: 'Chrono-Architect Zero',
    tagline: 'Swings between HYPER-ERA (1.6× clock, +50% dmg) & STASIS-ERA (frozen clock + Time-Shatter)!',
    body: [
      'Every 15s, Chrono-Architect Zero flips between HYPER-ERA (fast 1.6× clock, +50% match damage) and 8s STASIS-ERA (frozen clock, Temporal Ice & Time-Shatter charge).',
      'Matches in Stasis thaw ice and charge a massive Time-Shatter burst on return to Hyper-Era — and every Chrono-Paradox Perfect Parry steals +8s!',
    ],
    icon: 'lorc/hourglass',
    demo: { type: 'icons', items: [{ icon: 'lorc/hourglass', label: 'Hyper ↔ Stasis' }, { icon: 'lorc/stopwatch', label: '+8s Parry Steal' }] },
  },
  polar: {
    id: 'polar', kind: 'threat', title: 'Cryo-Cortex',
    tagline: 'Hits hurt double. Lasers fizzle.',
    body: ['Cryo-Cortex doubles damage both ways and weakens lasers by 40%.', 'Build around Burn, Holo, or clean Parries to conquer its Optional Challenges!'],
    icon: 'sparker/bear-face',
    demo: { type: 'icons', items: [{ icon: 'lorc/broken-heart', label: '×2 hurt' }, { icon: 'lorc/laser-warning', label: 'Lasers −40%' }] },
  },
  one_eyed: {
    id: 'one_eyed', kind: 'threat', title: 'The Glare',
    tagline: 'Gaze Drain countdowns, shifting traits, and weaker hint weapons.',
    body: ['Oracle Cyclo-Vox marks a 10-second Gaze Drain countdown card every 16 seconds, shifts a card trait every 12 seconds, and weakens hint-weapon chances by 25%.', 'Manual hints still work when you need one — hunt All Unique Matches for extra Challenge Stars!'],
    icon: 'lorc/cyclops',
    demo: { type: 'icons', items: [{ icon: 'lorc/stopwatch', label: '10s Gaze Drain' }, { icon: 'darkzaitzev/chameleon-glyph', label: '12s Shifts' }] },
  },
  feral: {
    id: 'feral', kind: 'threat', title: 'Fang-Dominion',
    tagline: 'Duds, armor and a shrinking board.',
    body: ['Fang-Dominion deals 10% duds, armors one card (3 hits to crack), and removes a card every 12 seconds.', 'Break the armored card fast and pack board-clearing tools for its Challenge Stars!'],
    icon: 'lorc/bestial-fangs',
    demo: { type: 'icons', items: [{ icon: 'lorc/cross-mark', label: '10% Duds' }, { icon: 'lorc/turtle-shell', label: 'Armor (3 hits)' }, { icon: 'caro-asercion/mole', label: '−1 card / 12s' }] },
  },
  kraken: {
    id: 'kraken', kind: 'threat', title: 'Tentacle Lock',
    tagline: 'Wraps one weapon type every 18s — match the locked card to snap it!',
    body: ['Admiral Tentacortex wraps 1 random weapon type every 18s (halving its procs) and marks a 12-second countdown card, while shuffling the board every 32s.', 'Match the marked card to snap the tentacle for ×1.5 damage and awaken your Evolutions!'],
    icon: 'delapouite/kraken-tentacle',
    demo: { type: 'icons', items: [{ icon: 'delapouite/kraken-tentacle', label: 'Tentacle Lock' }, { icon: 'lorc/cycle', label: '32s Shuffle' }, { icon: 'lorc/crystal-shine', label: 'Evolve ×3' }] },
  },
  world_eater: {
    id: 'world_eater', kind: 'threat', title: 'Void-Maw Omega',
    tagline: 'The board is being eaten.',
    body: ['Void-Maw Omega swallows 2 extra cards per match (3 on a mistake) and removes another every 10 seconds, with a 50% faster clock and a 25-second Heavy Slam (−2 ♥).', 'Grow the board with Field Size weapons and stay sharp to survive the devouring!'],
    icon: 'lorc/daemon-skull',
    demo: { type: 'icons', items: [{ icon: 'lorc/cross-mark', label: '−2 cards / match' }, { icon: 'lorc/stopwatch', label: '+50% clock' }, { icon: 'lorc/broken-heart', label: '25s Slam −2 ♥' }] },
  },
  porcupine: {
    id: 'porcupine', kind: 'threat', title: 'Needles',
    tagline: 'One wrong match costs three cards.',
    body: ['Viceroy Quill-Star removes 3 cards on every mistake, doubles damage dealt and taken, and lands a Heavy Slam (−2 ♥) if you go 35 seconds without a match.', 'Play clean, stack your Evolutions, and keep moving!'],
    icon: 'caro-asercion/porcupine',
    demo: { type: 'icons', items: [{ icon: 'lorc/cross-mark', label: 'Mistake: −3 cards' }, { icon: 'lorc/broken-heart', label: '×2 hurt' }, { icon: 'lorc/stopwatch', label: '35s Slam −2 ♥' }] },
  },

  // ── Elite branches (optional, tougher foes) ────────────────────────────
  elite: {
    id: 'elite', kind: 'threat', title: 'Elite Foe: Hoarder',
    tagline: 'Every match you make costs you a card.',
    body: ['Elite foes sit on side paths. They are optional, much tougher, and guard better loot.', 'Vault-Beav takes one extra card each time you match, and another every 18 seconds. The board keeps shrinking.'],
    icon: 'delapouite/beaver',
    demo: { type: 'icons', items: [{ icon: 'lorc/daemon-skull', label: 'Elite' }, { icon: 'lorc/cross-mark', label: '−1 card / match' }] },
  },
  sabotage: {
    id: 'sabotage', kind: 'threat', title: 'Sabotage',
    tagline: 'Your weapons work half as well.',
    body: ['Jammer-Zix tampers with three kinds of weapon at random. Each works half as often in this fight.', 'Lean on plain matches and your fighter\'s passives.'],
    icon: 'caro-asercion/goblin',
    demo: { type: 'icons', items: [{ icon: 'lorc/gear-hammer', label: '3 weapons −50%' }] },
  },
  double_armor: {
    id: 'double_armor', kind: 'threat', title: 'Double Armor',
    tagline: 'Two armored cards, and blasts barely work.',
    body: ['Monolith-Brain brings two armored cards. Each needs three matches to break.', 'Explosions and lasers are much weaker here, so you have to break the armor by hand.'],
    icon: 'delapouite/golem-head',
    demo: { type: 'icons', items: [{ icon: 'lorc/turtle-shell', label: '2 armored' }, { icon: 'lorc/bright-explosion', label: 'Blasts −55%' }] },
  },
  instant_death: {
    id: 'instant_death', kind: 'threat', title: 'No Hesitation',
    tagline: '30 seconds without a match triggers a Heavy Slam (−2 ♥).',
    body: ['Slam-Cortex lands a Heavy Slam (−2 ♥) if you go 30 seconds without a match.', 'Mistakes cost 2 hearts, your matches hit twice as hard, and the bear heals over time.'],
    icon: 'sparker/bear-face',
    demo: { type: 'icons', items: [{ icon: 'lorc/stopwatch', label: '30s Slam −2 ♥' }, { icon: 'lorc/broken-heart', label: '×2 hurt' }] },
  },
  bomb_swarm: {
    id: 'bomb_swarm', kind: 'threat', title: 'Bomb Swarm',
    tagline: 'Bombs keep coming.',
    body: ['Elite foes sit on side paths. They are optional, much tougher, and guard better loot. Some lead to even harder elites.', 'Detonator Swarm-Pods wire a bomb into about one in four new cards, and plant an 8-second countdown card. Defuse bombs fast for extra Stars!'],
    icon: 'delapouite/ant',
    demo: { type: 'icons', items: [{ icon: 'lorc/time-bomb', label: 'Many bombs' }, { icon: 'lorc/stopwatch', label: '8s countdown' }] },
  },
  deep_dark: {
    id: 'deep_dark', kind: 'threat', title: 'The Deep',
    tagline: 'Hidden cards, shuffling, and a foe that heals.',
    body: ['Ink-Nebula hides a third of the cards, shuffles the board every 30 seconds, and heals as time passes.', 'Three things you have learned, all at once.'],
    icon: 'delapouite/giant-squid',
    demo: { type: 'icons', items: [{ icon: 'caro-asercion/barn-owl', label: 'Hidden' }, { icon: 'lorc/cycle', label: 'Shuffle' }, { icon: 'lorc/heart-bottle', label: 'Heals' }] },
  },
  dragon: {
    id: 'dragon', kind: 'threat', title: 'Arch-Psychic Draconis',
    tagline: 'Armored Dragon Scales, a 35% faster clock, and double damage.',
    body: ['Two armored Dragon Scale cards (3 hits each). The clock runs 35% faster, and damage is doubled both ways (mistakes cost 2 hearts, matches hit twice as hard).', 'Bring a sharp Weapon Belt and evolved weapons.'],
    icon: 'lorc/dragon-head',
    demo: { type: 'icons', items: [{ icon: 'lorc/turtle-shell', label: '2 Armored (3 hits)' }, { icon: 'lorc/stopwatch', label: '+35% clock' }, { icon: 'lorc/broken-heart', label: '×2 damage' }] },
  },
  no_mercy: {
    id: 'no_mercy', kind: 'threat', title: 'No Mercy',
    tagline: 'No hints, weak graces, double damage.',
    body: ['Chrono-Reaper Nyx switches off hints, weakens grace and time weapons, and heals quickly.', 'Mistakes cost 2 hearts. Play clean or not at all.'],
    icon: 'lorc/grim-reaper',
    demo: { type: 'icons', items: [{ icon: 'lorc/light-bulb', label: 'No hints' }, { icon: 'lorc/broken-heart', label: '×2 hurt' }] },
  },
  cobra: {
    id: 'cobra', kind: 'threat', title: 'Viper Pit',
    tagline: 'Shifting traits, fused cards and snares.',
    body: ['Fang-Circuit shifts traits every 15 seconds and wires bomb timers onto random cards.', 'Snares cover the board too — defuse them fast for bonus damage and Challenge Stars!'],
    icon: 'skoll/cobra',
    demo: { type: 'icons', items: [{ icon: 'darkzaitzev/chameleon-glyph', label: 'Shifts' }, { icon: 'lorc/time-bomb', label: 'Bombs' }, { icon: 'lorc/wolf-trap', label: 'Snares' }] },
  },
  savage: {
    id: 'savage', kind: 'threat', title: 'Razor-Pulse',
    tagline: 'A sprinting clock that bites every match.',
    body: ['Razor-Pulse runs the clock 50% faster, takes 4 seconds per match, and plants bombs.', 'Few, huge matches win here. Combo, Hot Streak and evolutions are your friends.'],
    icon: 'lorc/claw-slashes',
    demo: { type: 'icons', items: [{ icon: 'lorc/stopwatch', label: '×1.5 clock' }, { icon: 'lorc/hourglass', label: '−4s / match' }, { icon: 'lorc/time-bomb', label: 'Bombs' }] },
  },
  abyss: {
    id: 'abyss', kind: 'threat', title: 'Ink Grotto',
    tagline: 'Hidden cards, shuffles and a short fuse.',
    body: ['Octo-Oracle hides 30% of new cards, shuffles every 40 seconds, and plants a 10-second countdown card.', 'Match face-down cards as they flip to rack up Challenge Stars!'],
    icon: 'lorc/octopus',
    demo: { type: 'icons', items: [{ icon: 'caro-asercion/barn-owl', label: 'Hidden' }, { icon: 'lorc/cycle', label: 'Shuffle' }, { icon: 'lorc/stopwatch', label: '10s countdown' }] },
  },

  // ── Practice ───────────────────────────────────────────────────────────
  practice: {
    id: 'practice', kind: 'rule', title: 'Cardboard UFO Dummy',
    tagline: 'It never falls and there is no clock. Try anything.',
    body: [
      'The dummy has endless health. There is no clock and no move limit: stay as long as you like.',
      'Everything you have learned so far is switched on. Pick a fighter and weapons on the way in and see what they do together.',
      'If you run out of hearts they simply refill. Nothing here earns stars or coins, and nothing is lost. Press Done when you have had enough.',
    ],
    fightTips: [
      { title: 'No pressure', text: 'The dummy never falls and nothing runs out. Try a fighter, a weapon, an evolution. Press DONE up here when you have had enough.', anchor: 'top' },
    ],
    icon: 'lorc/target-dummy',
    demo: {
      type: 'icons',
      items: [
        { icon: 'lorc/target-dummy', label: 'Endless health' },
        { icon: 'lorc/stopwatch', label: 'No clock' },
        { icon: 'lorc/shining-heart', label: 'Hearts refill' },
      ],
    },
  },

  // ── Fighters (shown when a fighter is unlocked) ────────────────────────
  // Each fighter brings core signature abilities (data/passives.ts).
  // Fighter trials (side branches) introduce them.
  fighter_healing: {
    id: 'fighter_healing', kind: 'fighter', title: 'Orange Tabby: Nine Lives & Scrappy',
    tagline: 'Low health is a weapon.',
    body: [
      'Nine Lives: start Wave 1 with 1 Overshield (blocks any 1 hit in Wave 1), and once per fight a knockout leaves you on 1 heart instead.',
      'Scrappy: every match deals +4 base damage, plus +3 more for each heart you are missing.',
    ],
    icon: 'lorc/cat',
    demo: { type: 'icons', items: [{ icon: 'lorc/broken-heart', label: '2 hearts down…' }, { icon: 'lorc/fist', label: '…+10 per match' }, { icon: 'lorc/cat', label: 'Nine Lives' }] },
    coachMark: { on: 'nine_lives', text: 'Nine Lives! Tabby landed on its feet with 1 heart, and Scrappy makes every match hit harder now.' },
  },
  fighter_fire: {
    id: 'fighter_fire', kind: 'fighter', title: 'Sly Fox: Combo & Hot Streak',
    tagline: 'Never stop moving.',
    body: [
      'Combo: a manual match within 6 seconds of your last one adds a step, +3 base damage each, up to +9. A mistake breaks it.',
      'Hot Streak: every 3 Combo steps arms your next manual match for +10 base damage and ×1.35 (Echo Matches never steal it).',
    ],
    fightTips: [
      { title: 'Reach Combo 2', text: 'Make 2 matches within 6 seconds of each other. The wolf hates it — hit Combo 2 for an extra Star!', anchor: 'top' },
    ],
    icon: 'caro-asercion/fox',
    demo: { type: 'icons', items: [{ icon: 'lorc/stopwatch', label: 'Match under 6s' }, { icon: 'lorc/lightning-branches', label: '+3 Combo (up to +9)' }, { icon: 'lorc/fireball', label: 'Every 3: +10 ×1.35' }] },
    coachMark: { on: 'combo', text: 'Combo! Keep matching within 6 seconds. Every 3 steps arms your next manual match for +10 & ×1.35.' },
  },
  fighter_grace: {
    id: 'fighter_grace', kind: 'fighter', title: 'Panda: Grudge & Thick Hide',
    tagline: 'Soak hits with Shield, unleash massive Grudge.',
    body: [
      'Grudge: losing a heart or blocking a hit with Shield stores 1 Grudge (up to 4). Your next match unleashes +6 base damage per Grudge.',
      'Thick Hide: start each wave with 1 Overshield (blocks any 1 heart loss and feeds Grudge).',
    ],
    fightTips: [
      { title: 'Soak & unleash', text: 'Build Grudge by blocking hits with Overshield or losing hearts, then unleash one massive counter-match for Challenge Stars!', anchor: 'top' },
    ],
    icon: 'delapouite/panda',
    demo: { type: 'icons', items: [{ icon: 'lorc/turtle-shell', label: '1 Shield / wave' }, { icon: 'lorc/fist', label: '+6 per Grudge' }, { icon: 'lorc/crossed-swords', label: 'Big Counter Match' }] },
    coachMark: { on: 'grudge', text: 'Grudge stored! Your next match unleashes bonus damage.' },
  },
  fighter_foresight: {
    id: 'fighter_foresight', kind: 'fighter', title: 'Emperor Penguin: Patience & Deep Freeze',
    tagline: 'Slow, deliberate, deadly.',
    body: [
      'Patience: a match made 5 seconds or more after your last one deals +5 base damage (keeps ticking during Deep Freeze).',
      'Deep Freeze: every Rainbow Match (all 3 colors) freezes the clock and foe for 1.5 seconds — letting you line up Patience Rainbows.',
    ],
    fightTips: [
      { title: 'Hunt Rainbows', text: 'The hawk speeds up the clock, and every Rainbow Match freezes it. Land 4 Rainbow Matches for Challenge Stars!', anchor: 'top' },
    ],
    icon: 'delapouite/penguin',
    demo: { type: 'icons', items: [{ icon: 'lorc/hourglass', label: '5s+ Match: +5' }, { icon: 'lorc/rainbow-star', label: 'Rainbow Match' }, { icon: 'lorc/snowflake-1', label: 'Freeze 1.5s' }] },
    coachMark: { on: 'freeze', text: 'Deep Freeze! The clock and the foe stand still. Take your time.' },
  },
  fighter_growth: {
    id: 'fighter_growth', kind: 'fighter', title: 'Corgi: Zoomies & Fetch',
    tagline: 'Shape the board.',
    body: [
      'Zoomies: every 5th manual match re-deals the board clean, creates 2 Power cards (+5 bonus damage), and grants 1 Shield.',
      'Fetch: matching a Power (+5), Gold, or Holo card brings a new one onto the board.',
    ],
    fightTips: [
      { title: 'Keep fetching', text: 'Every Power, Gold, or Holo card you match brings another. Match 8 for Challenge Stars!', anchor: 'bottom' },
    ],
    icon: 'delapouite/sitting-dog',
    demo: { type: 'icons', items: [{ icon: 'delapouite/jumping-dog', label: '5th Match: Zoomies' }, { icon: 'lorc/fist', label: '2 Power Cards (+5)' }, { icon: 'delapouite/sitting-dog', label: 'Fetch another' }] },
    coachMark: { on: 'redeal', text: 'Zoomies! A fresh, clean board.' },
  },
  fighter_oracle: {
    id: 'fighter_oracle', kind: 'fighter', title: 'Axolotl: Big Scoop & Tidal Counter',
    tagline: 'Ride the counter-wave and unleash Echo Matches.',
    body: [
      'Big Scoop: every 6th match triggers an Echo Match — full match damage and every on-match effect.',
      'Tidal Counter: +35% Perfect Parry window; every Parry deals +8 splash damage and surges Big Scoop 2 matches closer.',
    ],
    fightTips: [
      { title: 'Ride the tide', text: 'Parry Hydro-Pinch to surge Big Scoop right into Stagger and beat the clock for Challenge Stars!', anchor: 'top' },
    ],
    icon: 'caro-asercion/axolotl',
    demo: { type: 'icons', items: [{ icon: 'lorc/big-wave', label: '+35% Parry' }, { icon: 'caro-asercion/axolotl', label: 'Surge Scoop' }, { icon: 'lorc/echo-ripples', label: 'Echo Match' }] },
    coachMark: { on: 'scoop', text: 'Big Scoop! Axolotl triggered an Echo Match.' },
  },
  fighter_cairn: {
    id: 'fighter_cairn', kind: 'fighter', title: 'Cairn Turtle: Living Monument',
    tagline: 'Sculpt a Sticky Cairn across matches, then shatter it for a 2×2 blast.',
    body: [
      '+ Matching without a Cairn petrifies the center-most card into a Tier-1 Sticky Cairn (+10 bounty). Match it to chisel Tier 1→3 (up to +30 bounty & +3 Card Power per step), then shatter it (or crash 2 Cairns together!) for huge damage and a 2×2 blast.',
      '− Matches without a Cairn deal 20% less damage (×0.80), and skipping a Cairn for 2 matches crumbles it into a 1-match rubble dud.',
    ],
    icon: 'lorc/turtle',
    demo: { type: 'icons', items: [{ icon: 'lorc/stone-block', label: 'Petrify (+10)' }, { icon: 'lorc/turtle-shell', label: 'Chisel T1→T3' }, { icon: 'lorc/bright-explosion', label: '+30 & 2×2 Blast' }] },
    coachMark: { on: 'cairn_petrify', text: 'Cairn sculpted! Keep matching it to chisel Tier 3 (+30), or match two Cairns together for a Monolith Crash!' },
  },
  fighter_drake: {
    id: 'fighter_drake', kind: 'fighter', title: 'Ember Tiger: Crucible Blaze',
    tagline: 'Devour live White-Hot Embers right before they burn to ash.',
    body: [
      '+ All fires become 8.5s live Embers (last 2.5s White-Hot), and every match kindles 1 neighbor. Devouring Embers adds +3 (+14 White-Hot) & ×1.08 per card and jumps a fresh Ember.',
      '− Cold matches while Embers are lit deal 25% less damage (×0.75), and unharvested Embers expire into Ash Duds (overflow costs 1♥).',
    ],
    icon: 'delapouite/tiger-head',
    demo: { type: 'icons', items: [{ icon: 'lorc/campfire', label: '8.5s Live Ember' }, { icon: 'lorc/fireball', label: 'White-Hot +14' }, { icon: 'delapouite/tiger-head', label: '+3 & ×1.08 / Ember' }] },
    coachMark: { on: 'ember_kindle', text: 'Live Ember kindled! Match it right as it turns White-Hot for +14 & ×1.08!' },
  },
  fighter_prism: {
    id: 'fighter_prism', kind: 'fighter', title: 'Plump Pig: Chromatic Ladder',
    tagline: 'Climb strictly higher differing-trait counts — never repeat back-to-back.',
    body: [
      '+ Climbing strictly more differing traits in a row (1→2→3→4) scales +3/×1.12 → +6/×1.22 (+1 evolution charge) → +12/×1.40!',
      '− Repeating the exact same number of differing traits back-to-back deals 25% less damage (×0.75) and resets the ladder (dropping lower resets cleanly at ×1.00).',
    ],
    icon: 'lorc/pig-face',
    demo: { type: 'icons', items: [{ icon: 'delapouite/prism', label: 'Climb 1→2→3→4' }, { icon: 'lorc/rainbow-star', label: '+6 & ×1.22' }, { icon: 'lorc/pig-face', label: 'No Repeats!' }] },
    coachMark: { on: 'ladder_climb', text: 'Chromatic Ladder! Climb more differing traits in a row for bigger multipliers, and avoid repeating the same count back-to-back.' },
  },
  fighter_raccoon: {
    id: 'fighter_raccoon', kind: 'fighter', title: 'Bandit Raccoon: Counterfeit Stamp',
    tagline: 'Turn exact 1-trait near-misses into explosive Contraband Matches.',
    body: [
      '+ Start with 2 Graces and a Forgery Stamp (recharges every 4 honest matches). Any 1-trait-off near-miss fires as a full +6 & ×1.15 Contraband Match with all card & Grace procs!',
      '− Honest matches deal 20% less damage (×0.80), and sloppy 2+-trait misses trigger a Felony Bust (−2♥ & lose 1 Grace).',
    ],
    icon: 'delapouite/raccoon-head',
    demo: { type: 'icons', items: [{ icon: 'delapouite/post-stamp', label: 'Every 4: Stamp' }, { icon: 'lorc/clover', label: '+6 & ×1.15' }, { icon: 'lorc/broken-heart', label: '2+-Off = −2♥' }] },
    coachMark: { on: 'contraband', text: 'Contraband Match! Exact 1-trait near-misses hit for full +6 & ×1.15 while keeping your streaks alive.' },
  },
  fighter_octopus: {
    id: 'fighter_octopus', kind: 'fighter', title: 'Crafty Platypus: Shell Game',
    tagline: 'Remember newly flipped face-down cards to build a rising blind-match chain.',
    body: [
      '+ After every match, 1 new card flashes face-up for 2.5s before flipping face-down. Matching a face-down card deals ×1.30 damage and adds +30% for every consecutive face-down match (×1.60, ×1.90, ×2.20...)',
      '− Skipping face-down cards resets your chain (and lets more cards flip face-down so you can sweep 3 at once!). A wrong guess on a face-down card flips it up and costs 3s — Free Peek anytime.',
    ],
    icon: 'ui/platypus',
    demo: { type: 'icons', items: [{ icon: 'lorc/drama-masks', label: '2.5s Flash → Flip' }, { icon: 'delapouite/sparkles', label: '×1.30 (+30% Chain)' }, { icon: 'lorc/eyeball', label: 'Free Peek' }] },
    coachMark: { on: 'shell_veil', text: 'Shell Game! Remember this card before it flips face-down, then match it for ×1.30 (+30% per consecutive face-down match) — or Free Peek anytime.' },
  },
  fighter_storm: {
    id: 'fighter_storm', kind: 'fighter', title: 'Chill Capybara: Voltaic Storm',
    tagline: 'Match All-Bolt matches to flip ON extra traits and ride a 10s lightning dare.',
    body: [
      '+ An All-Bolt match flips ON +1 extra trait (+7 & ×1.35) and starts a 10s Storm countdown. Match All-Bolt again during Storm to escalate to +2 traits (+14 & ×1.70) & +10s!',
      '− Fail to land an unhinted match before the 10s Storm expires → lose 1♥. Matches outside a Storm deal 20% less damage (×0.80).',
    ],
    icon: 'caro-asercion/capybara',
    demo: { type: 'icons', items: [{ icon: 'sbed/electric', label: 'All-Bolt: +7 ×1.35' }, { icon: 'lorc/stopwatch', label: '10s Unhinted' }, { icon: 'lorc/lightning-branches', label: 'T2: +14 ×1.70' }] },
    coachMark: { on: 'storm_start', text: 'Voltaic Storm! Score an unhinted match within 10s to ride +7 & ×1.35 safely — or hit All-Bolt again for Tier 2 (+14 & ×1.70)!' },
  },
  fighter_viper: {
    id: 'fighter_viper', kind: 'fighter', title: 'Sleepy Sloth: Slow Stretch',
    tagline: 'Rest patiently up to ×1.50, then chain 2–3 matches inside 3 seconds!',
    body: [
      '+ Waiting up to 9.5s ramps your next match up to ×1.50. After Match 1, land Match 2 within 3s (×1.15) to stay safe, and land Match 3 within 3s for a ×2.00 finale!',
      '− After Match 1, failing to land Match 2 inside the 3.0s window costs 1♥!',
    ],
    icon: 'caro-asercion/sloth',
    demo: { type: 'icons', items: [{ icon: 'lorc/hourglass', label: 'Wait → ×1.50' }, { icon: 'lorc/stopwatch', label: '3s Mandatory #2' }, { icon: 'lorc/claw-slashes', label: '3rd = ×2.00' }] },
    coachMark: { on: 'viper_strike', text: 'Chain started! Land Match 2 within 3 seconds to stay safe, then chain Match 3 for ×2.00!' },
  },
  fighter_hare: {
    id: 'fighter_hare', kind: 'fighter', title: 'March Hare: The 4/4 Pocket',
    tagline: 'Hit the pulsing emerald beat pocket — never rush, never drag.',
    body: [
      '+ Match inside the 2.2s–4.4s Beat Pocket (Perfect Parries always count On-Beat) to climb Harmony (+2 & +5% per stack, max 5 = +10 & ×1.25) and double weapon triggers at Peak!',
      '− Rushing too early OR dragging too late deals 25% less damage (×0.75) and resets Harmony.',
    ],
    icon: 'delapouite/rabbit',
    demo: { type: 'icons', items: [{ icon: 'delapouite/metronome', label: '2.2–4.4s Pocket' }, { icon: 'lorc/echo-ripples', label: 'Max +10 ×1.25' }, { icon: 'delapouite/rabbit', label: 'No Rush/Drag' }] },
    coachMark: { on: 'beat_hit', text: 'On-Beat! Stay inside the emerald beat pocket to climb Harmony up to +10 & ×1.25.' },
  },
  fighter_monkey: {
    id: 'fighter_monkey', kind: 'fighter', title: 'Monkey: Third-Card Crown',
    tagline: 'Tap two cheap cards first, then crown your strongest card 3rd for 3× value!',
    body: [
      '+ Your 3rd selected card in a match counts for triple (3×) damage, Holo shine, and Gold coins! Save your biggest Power, Holo, Board-Slot Power, or Gold card for last.',
      '− Your 1st and 2nd selected cards count for half (0.5×) — tapping a strong card early wastes its bonus!',
    ],
    icon: 'lorc/monkey',
    demo: { type: 'icons', items: [{ icon: 'lorc/crown', label: '3rd Card = 3×' }, { icon: 'delapouite/sparkles', label: '1st & 2nd = 0.5×' }, { icon: 'lorc/crown-coin', label: 'Power, Holo & Gold' }] },
    coachMark: { on: 'monkey_crown', text: 'Third-Card Crown! Tap two ordinary cards first, then finish on your strongest card for 3× damage, Holo shine, and Gold!' },
  },

  // ── Advanced Systems (Workshop, Purity, Evolutions, Bounties) ──
  workshop: {
    id: 'workshop',
    kind: 'feature',
    title: 'The Workshop',
    tagline: 'Spend coins on permanent upgrades & weapon tuning at Camp.',
    body: [
      'Spend Coins at Camp on permanent upgrades (extra Hearts, stronger hits, bonus Coins) and Weapon Tuning to power up your favorite gear.',
      'Every Workshop upgrade refunds 100% of its coins anytime!',
    ],
    icon: 'lorc/gear-hammer',
    demo: {
      type: 'icons',
      items: [
        { icon: 'lorc/gear-hammer', label: 'Tune Gear' },
        { icon: 'lorc/crown-coin', label: 'Camp Boosts' },
        { icon: 'lorc/recycle', label: '100% Refund' },
      ],
    },
  },
  purity_chain: {
    id: 'purity_chain',
    kind: 'feature',
    enables: 'purity',
    title: 'Escalating Purity',
    tagline: 'Climb from simple matches up to All Unique Matches!',
    body: [
      'Match 1 differing trait, then 2 differing traits, then a 3+ differing All Unique Match for chunky base damage and extra coins!',
      'Mistakes reset the chain.',
    ],
    fightTips: [
      { title: 'Climb the ladder', text: 'Match a simple 1-trait-different match first, then 2-different, then an All Unique Match for chunky base damage and coins!', anchor: 'top' },
    ],
    icon: 'lorc/lightning-branches',
    demo: {
      type: 'icons',
      items: [
        { icon: 'lorc/stone-block', label: '1-Different' },
        { icon: 'lorc/lightning-branches', label: '2-Different (+dmg)' },
        { icon: 'lorc/rainbow-star', label: 'All Unique (Max!)' },
      ],
    },
    coachMark: { on: 'purity', text: 'Escalating Purity! Rising trait variety deals bonus base damage and drops extra coins.' },
  },
  evolutions: {
    id: 'evolutions',
    kind: 'feature',
    enables: 'evolutions',
    title: 'Evolutions',
    tagline: 'Pick 1 of 3 Evolutions per weapon — hit its in-fight goal to awaken it!',
    coach: 'Watch your weapon belt — hit its goal to evolve!',
    body: [
      'Every Armory weapon has 3 Evolutions unlocked through Bounties. Pick 1 to equip per weapon in Camp or Level Preview.',
      'Hit a weapon’s in-fight goal to awaken it! Permanent evolutions (∞) stay active all fight and power up again when re-triggered, while One-Shot evolutions unleash a single huge finisher.',
    ],
    lessons: [
      {
        title: 'Pick 1 of 3 Evolutions',
        body: [
          'Every weapon in the Armory has 3 distinct Evolutions. Your starter evolution, Marked Column on Blast Powder, is ready right away!',
          'Tap any weapon in Camp Armory or Level Preview to inspect its Synergy tags and swap between its unlocked Evolutions in one tap.',
        ],
        demo: {
          type: 'icons',
          items: [
            { icon: 'lorc/bright-explosion', label: 'Blast Powder' },
            { icon: 'lorc/sparky-bomb', label: 'Marked Column' },
            { icon: 'lorc/crystal-shine', label: '1 of 3 Evos' },
          ],
        },
      },
      {
        title: 'Chase the goal mid-fight',
        body: [
          'Every equipped weapon tracks its own goal right on your Weapon Belt (like triggering 3 explosions on Blast Powder for Marked Column).',
          'When a belt slot glows warm amber, you are one step away from evolving! Tap any belt weapon mid-fight to check its goal.',
        ],
        demo: {
          type: 'icons',
          items: [
            { icon: 'lorc/archery-target', label: 'Hit Goal' },
            { icon: 'lorc/power-lightning', label: 'Almost Ready' },
            { icon: 'lorc/crystal-shine', label: '∞ Permanent' },
          ],
        },
      },
      {
        title: 'Permanent power-ups & One-Shots',
        body: [
          'Permanent evolutions stay active for the entire rest of the fight — and hitting their goal again powers them up to a higher Tier!',
          'One-Shot evolutions unleash one dramatic game-changing finisher when triggered, then recharge so you can set up another huge turn.',
        ],
      },
    ],
    fightTips: [
      { title: 'Belt evolution progress', text: 'Each equipped weapon tracks its evolution right on your Weapon Belt. Blast Powder’s Marked Column awakens after 3 explosions!', anchor: 'top' },
      { title: 'Awaken an evolution', text: 'Permanent evolutions stay active all fight (re-trigger to power up!), while One-Shot evolutions fire a single huge finisher. Tap any belt weapon to check its goal!', anchor: 'top' },
    ],
    icon: 'lorc/crystal-shine',
    demo: {
      type: 'icons',
      items: [
        { icon: 'lorc/archery-target', label: 'Hit Goal' },
        { icon: 'lorc/crystal-shine', label: '∞ All Fight' },
        { icon: 'lorc/power-lightning', label: 'Power Up / 1-Shot' },
      ],
    },
    coachMark: { on: 'evo_almost', text: 'Almost ready! One more step to evolve your weapon!' },
  },
  bounty_board: {
    id: 'bounty_board',
    kind: 'feature',
    title: 'Bounty Board',
    tagline: 'Every Armory weapon opens its own Bounties — unlock Evolutions & new gear!',
    body: [
      'Unlocking any Armory weapon opens 3 weapon-linked Bounties tailored to it — 188 Bounties total across the campaign.',
      'Try different weapons to complete single-fight feats that unlock cross-weapon Evolutions, brand-new Armory weapons, and coins!',
    ],
    icon: 'lorc/trophy',
    demo: {
      type: 'icons',
      items: [
        { icon: 'lorc/gems', label: 'Try Weapons' },
        { icon: 'lorc/trophy', label: '188 Bounties' },
        { icon: 'lorc/crystal-shine', label: 'Win Evos & Gear' },
      ],
    },
  },
  set_parry: {
    id: 'set_parry',
    kind: 'rule',
    title: 'Parrying',
    tagline: 'Make a match while a foe winds up to Parry & Stagger!',
    body: [
      'Watch the attack bar above the board. While a foe winds up a strike, making ANY valid match parries it (+5 base, ×1.15) and opens a Stagger window.',
      'Hold your match until the final golden glow to score a PERFECT PARRY — bursting +16 base damage (×1.35), charging all weapon evolutions, and opening an 8-second ×1.35 Stagger (+8 base/match)!',
    ],
    coach: 'Foe winding up! Make ANY match to Parry (gold = Perfect)!',
    icon: 'lorc/sword-clash',
    demo: {
      type: 'icons',
      items: [
        { icon: 'lorc/sword-clash', label: 'Any Match Parries' },
        { icon: 'lorc/shield-reflect', label: 'Gold = Perfect!' },
        { icon: 'lorc/bright-explosion', label: '+8 & ×1.35 Stagger' },
      ],
    },
  },
  counter_parry: {
    id: 'counter_parry',
    kind: 'rule',
    title: 'Counter-Parries',
    tagline: 'Match the foe’s counter rule to shatter their attack!',
    body: [
      'Tougher foes demand a specific Counter Match during their wind-up — such as 3 Orange cards, 3 Circles, or a Rainbow Match.',
      'Landing the required Counter Match shatters the attack (+10 base, ×1.25) and opens a 5-second ×1.35 Stagger (+8 base/match — or 8s & +16 base on a golden Perfect Parry)!',
    ],
    coach: 'Watch the counter rule! Match it to Counter & Stagger!',
    icon: 'lorc/shield-reflect',
    demo: {
      type: 'icons',
      items: [
        { icon: 'lorc/crystal-shine', label: 'Read Counter Rule' },
        { icon: 'lorc/shield-reflect', label: 'Match to Counter' },
        { icon: 'lorc/bright-explosion', label: '+8 & ×1.35 Stagger' },
      ],
    },
  },
  evo_counter: {
    id: 'evo_counter',
    kind: 'feature',
    title: 'The EVO Counter',
    tagline: 'Every evolution you pull off raises your EVO Counter by +1 and supercharges your other evolutions!',
    body: [
      'At the start of every battle, your EVO Counter begins at 0. Every time any weapon evolves — or powers up again — your EVO Counter climbs by +1 with no upper cap.',
      'Many evolutions pull straight from your EVO Counter: easier ones add or multiply by it, while harder evolutions square it, cube it, or double and triple your match damage for every EVO!',
      'Anti-Evo builds can even cash in your EVO Counter or suppress other evolutions to flood the board with Coins, Hearts, Overshields, or permanent Board-Slot Power. Tap the EVO badge anywhere to check how it works!',
    ],
    icon: 'lorc/crystal-shine',
    demo: {
      type: 'icons',
      items: [
        { icon: 'lorc/crystal-shine', label: '+1 Every Evo' },
        { icon: 'delapouite/sparkles', label: 'Powers Other Evos' },
        { icon: 'lorc/bright-explosion', label: 'Uncapped Scaling' },
      ],
    },
  },
};

/**
 * @deprecated Old key for the evolutions lesson; the same entry as `evolutions`.
 * Not enumerable, so lists built from MECHANICS show it once.
 */
Object.defineProperty(MECHANICS, 'weapon_evolutions', { value: MECHANICS.evolutions, enumerable: false });

export const getMechanic = (id: string): MechanicDef => {
  const m = MECHANICS[id];
  if (!m) throw new Error(`Unknown mechanic: ${id}`);
  return m;
};
