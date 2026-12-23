/**
 * Summit Peak — Ultra-Scannable Stat Lines (`src/lab/itemStats.ts`).
 *
 * Replaces prose walls on Shop and Free-Evolution cards with 2–3 instant color-coded
 * stat bullets readable in under 1 second:
 *   - `pos` (emerald green): direct bonus / damage / chance / coins
 *   - `synergy` (teal/violet): trigger condition or cross-attribute bridge
 *   - `neg` (crimson red): explicit +/- trade-off downside
 *   - `neutral` (slate): board rule or helper note
 *
 * 100% coverage across all 28 Weapons (+ 28 Permanent Evolutions) and all 89 Relics,
 * enforced statically by `scripts/validate-summit-peak.ts`.
 */
import type { LabItemStatLine } from './types';

const p = (text: string): LabItemStatLine => ({ text, tone: 'pos' });
const s = (text: string): LabItemStatLine => ({ text, tone: 'synergy' });
const n = (text: string): LabItemStatLine => ({ text, tone: 'neg' });
const u = (text: string): LabItemStatLine => ({ text, tone: 'neutral' });

/** Scannable base stat bullets for all 28 Weapons. */
export const LAB_WEAPON_STAT_LINES: Readonly<Record<string, readonly LabItemStatLine[]>> = {
  'link-stone': [s('Weaves 1 Link / match'), p('Snap Links → +7 DMG ea')],
  'blast-powder': [p('+30% Blast (+20% Circles)'), p('Blows neighbors +11 ea')],
  'flint-spark': [p('+30% Fire (+20% Orange)'), p('Burns 2 (+12) · +1 Slot')],
  'paint-roller': [s('Paints touching cards'), p('+5 Pwr (3× +9 on 1-Color)')],
  'falling-tiles': [s('Cards drop into gaps'), p('+4 Card Pwr per row drop')],
  'neat-freak': [u('Auto-sorts board'), p('3 Touching → +22 · +15% Blast')],
  'clarity-lens': [s('Every 3rd: −1 Trait (2×)'), p('+4 Pwr to all cards')],
  'field-stone': [p('+2 Bottom-Row Slot Pwr'), n('+3 Cards on board')],
  magnet: [s('Auto-Marks 2 cards'), p('Match Mark → +18 DMG')],
  'war-drum': [s('Match <5.5s → Speed Streak'), p('+4×Streak DMG · +4 Pwr')],
  'keen-dagger': [p('+20% Crit (2× DMG)'), s('1-Shape Set → +20% Crit')],
  'vitality-bloom': [p('+1 Max ♥'), s('Every 4th: +1♥ (Full: +8¢/+1Sh)')],
  'mirror-shard': [s('Reuse last match spot'), p('+3 Perm Slot Pwr')],
  'prismatic-ray': [p('+30% Laser (Row +11 ea)'), s('Rainbow → Free Laser')],
  'chaos-shard': [p('+35% Ricochet'), p('3 random zaps · +10 ea')],
  'rally-horn': [s('All-Bolt → +5 Perm Charge'), p('Deals Charge · Refills 1 Bolt')],
  pinata: [s('Auto-drops on board!'), p('Match 2× → +35 DMG · +10¢')],
  'greedy-chest': [s('Auto-drops Chest card'), p('Grows +9 DMG · +3¢ / turn')],
  'aegis-ward': [p('Start +2 Overshields'), s('Per Shield: +7 DMG · +10% Laser')],
  'trash-compactor': [p('+25% Blast · +15 Base DMG'), n('−3 Cards on board')],
  'crossbow-sight': [p('+25% Crit (2× DMG)'), s('Marked match = 100% Crit')],
  'glass-lance': [p('+25% Crit · Crit → Laser'), n('−1 Max ♥')],
  'heart-siphon': [p('+15% Crit'), s('2nd Crit → +1♥ (Full: +28)')],
  'echo-stone': [p('+25% Echo (Free Match!)'), n('−10% Base DMG')],
  'prism-compass': [s('All-Unique match:'), p('+10% Laser & +10% Blast')],
  'overvolt-coil': [s('All-Bolt: Refill 3 + Link'), p('+30% Ricochet this wave')],
  'prism-veil': [p('×1.75 DMG · +35% Holo · +6¢'), n('4th Trait (Shading) ON')],
  'sniper-lens': [p('+30% Crit (2× DMG)'), s('Crit → +2 Perm Slot Pwr')],
};

/** Scannable evolved stat bullets for all 28 Permanent Weapon Evolutions. */
export const LAB_WEAPON_EVO_STAT_LINES: Readonly<Record<string, readonly LabItemStatLine[]>> = {
  'link-stone': [s('Weaves 2 Links / match'), p('2-Hop Snap · +11 DMG ea')],
  'blast-powder': [p('+45% Blast Chance'), p('Wipes whole column +15 ea')],
  'flint-spark': [p('+45% Fire · Burns 4 (+16)'), p('+2 Perm Slot Pwr')],
  'paint-roller': [s('Paints 4 cards (+12 Pwr)'), p('Weaves 1 Link between them')],
  'falling-tiles': [p('+6 Card Pwr / row drop'), s('2+ rows → Gold Coin card')],
  'neat-freak': [p('Touching → +38 · +20% Blast'), p('+2 Perm Slot Pwr ×3')],
  'clarity-lens': [s('Every 2nd: −1 Trait'), p('Turns 2 cards Holo')],
  'field-stone': [p('+4 Bottom-Row Slot Pwr'), p('Start +2 Holo cards')],
  magnet: [s('Auto-Marks 3 cards'), p('Mark → +30 DMG + Col Laser')],
  'war-drum': [p('+7×Streak DMG · +15% Bounce'), p('+1 Perm Slot Pwr')],
  'keen-dagger': [p('+35% Crit · 2.5× Crit DMG'), s('1-Shape Set → +25% Crit')],
  'vitality-bloom': [p('+2 Max ♥'), s('Every 3rd: +1♥ (Full: +12¢/+2Sl)')],
  'mirror-shard': [s('Reuse last match spot'), p('+3 Perm Slot whole row!')],
  'prismatic-ray': [p('+45% Laser Chance'), p('Cross-Laser (Row+Col) +15')],
  'chaos-shard': [p('+50% Bounce · 5 zaps +14'), s('Last target turns Holo')],
  'rally-horn': [p('All-Bolt → +8 Perm Charge'), s('Refills 2 Bolts + Free Laser')],
  pinata: [p('Crack 2× → +55 DMG · +16¢'), s('2 Holo neighbors + Free Blast')],
  'greedy-chest': [p('Grows +15 DMG · +5¢ / turn'), s('Opening fires Free Blast')],
  'aegis-ward': [p('Start +3 Shields'), s('3rd match: +1 Sh + Blasts')],
  'trash-compactor': [s('Every 4th: Full Board Wipe'), p('+12 DMG per card + Links')],
  'crossbow-sight': [p('+35% Crit · Mark = 100% Crit'), s('Stamps 1 fresh Mark')],
  'glass-lance': [p('+35% Crit · Crit → +5¢'), s('Crit fires Cross-Laser!')],
  'heart-siphon': [p('+25% Crit'), s('Every Crit → +1♥ (Full: +40+Bl)')],
  'echo-stone': [p('+40% Echo Chance'), s('Echo turns 1 card Holo')],
  'prism-compass': [s('All-Unique match:'), p('+20% Laser/Blast · +8% Echo · +2Sl')],
  'overvolt-coil': [s('All-Bolt: 3 Bolts + 2 Links'), p('+30% Echo for that match')],
  'prism-veil': [p('×2.25 DMG · +10¢'), s('Rainbow → Free Laser')],
  'sniper-lens': [p('+45% Crit · Crit → +6¢'), s('Crit → +3 Slot Pwr ×3!')],
};

/** Scannable stat bullets for all 89 Converter Relics & Specialists. */
export const LAB_RELIC_STAT_LINES: Readonly<Record<string, readonly LabItemStatLine[]>> = {
  // Tier 1 (20)
  'lucky-clover': [p('+15 Luck (Rarer Shop/Gold)'), n('−5% Base DMG')],
  'copper-coil': [p('+20% Blast · +4 Blast DMG'), n('−10% Fire %')],
  'prism-shard': [p('+20% Laser · +10% Rainbow'), n('−10% Blast %')],
  'ember-tinder': [p('+20% Fire · +4 Burn DMG'), n('−10% Laser %')],
  'bouncer-pin': [p('+20% Bounce · +3 Zap DMG'), n('−10% Fire %')],
  'gilded-tethers': [s('Per Active Link:'), p('+1¢ every match')],
  'pyro-mint': [s('On Fire:'), p('+4¢ · 1 Gold Card')],
  'speed-sparks': [s('Fast Match (<5.5s):'), p('+15% Fire · +3¢')],
  'blast-marks': [s('On Blast:'), p('Marks 2 surviving cards')],
  'pinball-sparks': [s('On Ricochet:'), p('+10% Fire (wave) · +3¢')],
  'holo-mint': [s('Match Holo card:'), p('+8¢ · +3 Perm Luck')],
  'shield-mint': [s('Every 2nd at Full ♥:'), p('+1 Shield · +6¢')],
  'clarity-conduit': [s('On Clarity Trigger:'), p('2 Holo · +8 Perm Luck')],
  'sticky-shrapnel': [s('Crack Piñata/Sticky:'), p('Free Blast · +2 Slot Pwr')],
  'sharp-whetstone': [p('+15% Crit (2× / >100% 3×)'), n('−5% Coin Gain')],
  'lucky-edge': [p('+10 Luck · +5% Crit / 10 Luck'), n('−10% Fire %')],
  'honey-tea': [p('+1 Max ♥ · +1♥ per Wave'), n('−5% Base DMG')],
  'heart-charm': [p('+2 Max ♥ (+2 ♥ now)'), n('−10% Coin Gain')],
  'medic-pouch': [s('Every 5th Match:'), p('+1♥ (Full: +6¢) · +1 Shop Heal')],
  'clover-salve': [p('+10 Luck'), s('25+ Luck Wave Clear → +1♥')],

  // Tier 2 (37)
  'rainbow-focus': [p('Rainbow → +50% DMG · +5¢'), n('−25% Non-Rainbow DMG')],
  'volt-purist': [p('All-Bolt → +55% · +4 Charge'), n('−20% Non-Bolt DMG')],
  'pyro-obsession': [p('+35% Fire · +7 Burn DMG'), n('−20% Blast & Laser %')],
  'demolition-pact': [p('+35% Blast · +6 Blast DMG'), n('−20% Fire · −15% Coins')],
  'prism-refraction': [p('+35% Laser · +5 Laser DMG'), n('−20% Bounce · −15% Blast')],
  'pinball-fever': [p('+35% Bounce · +1 Bounce'), n('−20% Laser %')],
  'loaded-dice': [p('+25 Luck · Gold → +10% Bl/Ls'), n('−1 Max ♥')],
  'leprechaun-coin': [p('+15 Luck · +15% ¢ / 20 Luck'), n('−15% Fire & Bounce %')],
  'heavy-purse': [p('+1 Base DMG / 4¢ held (max 45)'), n('−10% Coin Gain')],
  'blast-anvil': [s('On Blast:'), p('+1 Perm Slot Pwr (up to 3)')],
  'web-forge': [s('Per 2 Links: +1 Perm Slot'), n('−10% Blast %')],
  'ember-blasts': [s('Blast → 45% Free Fire'), n('−10% Laser %')],
  'power-magnet': [s('Per 12 Total Slot Pwr:'), p('+10% Holo Chance')],
  'holo-fuse': [s('Match Holo → Free Blast'), n('−10% Fire %')],
  'cramped-dynamite': [p('+40% Blast · +20% Fire'), n('−3 Cards on board')],
  'sprawl-loom': [p('+3 Cards · +2 Start Links'), n('−15% Base DMG')],
  'laser-mint': [s('On Laser:'), p('+5¢ · 1 Gold Card')],
  'laser-anvil': [s('On Laser:'), p('+1 Perm Slot Pwr (up to 3)')],
  'chain-ricochet': [s('Per Link: +12% Bounce'), n('−10% Fire %')],
  'mark-blast': [s('Match Mark → Free Blast'), n('−10% Laser %')],
  'mark-tether': [s('Match Mark:'), p('Weaves 1 Link · +6¢')],
  'rainbow-mint': [s('Rainbow Match:'), p('+8¢ · 1 Holo Card')],
  'rainbow-links': [s('Rainbow → 1 Link · +2 Slot'), n('−10% Fire %')],
  'bolt-forge': [s('All-Bolt Match:'), p('+3 Perm Slot ×3 · +8¢')],
  'shield-cannon': [s('Per Shield: +20% Bl · +15% Ls'), n('−10% Coin Gain')],
  'streak-cascade': [s('Per Streak: +8% Bnc/Fire +4% Ech'), n('−10% Base DMG')],
  'crit-mint': [p('+10% Crit'), s('Every Crit → +6¢')],
  'crit-shrapnel': [p('+10% Crit · 2nd Crit → Blast'), n('−10% Laser %')],
  'crit-surgeon': [p('+10% Crit'), s('3rd Crit → +1♥ (Full: +1 Sh)')],
  'precision-pact': [p('+30% Crit · +25% Crit DMG'), n('−15% Blast & Fire %')],
  'tempo-edge': [s('Per Streak: +8% Crit (wave)'), n('−10% Fire %')],
  'blood-anvil': [p('+1 Max ♥ · +4 DMG / ♥ > 4'), n('−10% Blast %')],
  'overheal-cannon': [s('Heal at Full ♥:'), p('Free Blast · +18 Burst DMG')],
  'iron-heart': [p('+2 Max ♥ · +1 Start Shield'), n('−10% Echo %')],
  'golden-apple': [p('+1 Max ♥ · Full ♥ → +4¢'), n('−10% Fire %')],
  'rainbow-nectar': [s('Every 2nd Rainbow:'), p('+1♥ · +10% Crit (wave)')],
  'link-mender': [s('Snap 2+ Links (1×/wave):'), p('+1♥ (Full: +1 Shield)')],

  // Tier 3 (24)
  'powder-purse': [s('+10% Blast / 20¢ earned'), n('−15% Fire %')],
  'shrapnel-loom': [s('Every 4 Blasted cards:'), p('Weaves 1 Link')],
  'volatile-tethers': [s('Snap 2+ Links → +30% Echo'), n('−15% Blast %')],
  'smelters-echo': [s('+5% Perm Echo / 6 burns'), n('−15% Laser %')],
  'echo-forge': [s('On Echo Match:'), p('+2 Perm Slot Pwr ×3')],
  'echo-mint': [s('On Echo Match:'), p('+7¢ · Weaves 1 Link')],
  'anvil-quake': [s('+10% Blast / 15 Slot Pwr'), n('−15% Coin Gain')],
  'coin-shimmer': [s('Per 30¢ held:'), p('+10% Holo · +5% Echo')],
  'midas-debt': [p('×1.75 Coins from all sources'), n('−25% Base DMG')],
  'glass-furnace': [p('×1.85 All Proc DMG!'), n('−2 Max ♥')],
  'laser-loom': [s('Laser → Weaves 1 Link'), n('−10% Fire %')],
  'pinball-bombs': [s('Every 4 Bounces:'), p('Guaranteed Free Blast')],
  'coin-beam': [s('+10% Laser / 25¢ earned'), n('−15% Blast %')],
  'mark-echo': [s('Per Marked card on board:'), p('+12% Echo Chance')],
  'bolt-battery': [s('All-Bolt → +8% Perm Ls/Bnc'), n('−10% Fire %')],
  'rainbow-beam': [s('Rainbow Match:'), p('Free Laser · +5% Perm Laser')],
  'unique-purist': [p('All-Unique → +70% · +10% Ls'), n('−25% Non-Unique DMG')],
  'unique-anvil': [s('All-Unique Match:'), p('+3 Perm Slot ×3 · 1 Link')],
  'rabbits-foot': [p('+35 Luck · +5% Hl / +4% Ech'), n('−15% Base DMG')],
  'crit-echo': [p('+15% Crit · Crit → +25% Echo'), n('−15% Blast %')],
  'razor-links': [s('Per Link: +12% Crit'), n('−10% Laser %')],
  'titans-heart': [p('+3 Max ♥ · +5 DMG per ♥'), n('−15% Coin Gain')],
  'vitality-forge': [s('Any Heal or Overheal:'), p('+3 Perm Center Slot Pwr')],
  'phoenix-feather': [s('Fatal Mistake (1×/wave):'), p('Revive +2♥ · Free Blast')],

  // Tier 4 Legendary (8)
  'bolt-surge': [s('Per 2 Bolt Charge:'), p('+10% Blast · +5% Echo')],
  'unique-snowball': [s('Every All-Unique Match:'), p('+15% Bl · +10% Ech · +10¢')],
  'jackpot-crown': [p('+30 Luck · Luck → Bl/Ls/Crit'), n('−2 Max ♥')],
  'chroma-supernova': [p('Rainbow → Free Blast + Laser'), n('−30% Non-Rainbow DMG')],
  'inferno-core': [p('Fire ⇄ Blast Infinite Loop!'), n('−25% Laser & Bounce %')],
  'omega-anvil': [p('2× Slot Pwr DMG · +2 Slot'), n('−20% Coin Gain')],
  'executioners-crown': [p('+40% Crit · 2.5×/3.5× Crits'), n('−2 Max ♥')],
  'immortal-bloom': [p('+3 Max ♥'), s('Full ♥: +35% Cr/+25% Ech/+25% ¢')],
};

export const getLabWeaponStatLines = (id: string, evolved = false): readonly LabItemStatLine[] =>
  (evolved ? LAB_WEAPON_EVO_STAT_LINES[id] : LAB_WEAPON_STAT_LINES[id]) ?? [];

export const getLabRelicStatLines = (id: string): readonly LabItemStatLine[] =>
  LAB_RELIC_STAT_LINES[id] ?? [];
