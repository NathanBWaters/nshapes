import { BridgeEffectType, BridgeTriggerType, Character, Player, PlayerStats, Weapon, WeaponRarity } from '../types';
import { DEFAULT_EFFECT_CAPS, STARTING_STATS, getRarityChancesForRound } from './gameConfig';

export { DEFAULT_EFFECT_CAPS };

export const DEFAULT_PLAYER_STATS: PlayerStats = {
  level: 0, luck: 0, explosion: 0, damage: 1, bombTimer: 20, ...STARTING_STATS,
  connectionChance: 0, startingConnections: 0, echoTimeBonusPerLink: 0,
  linkedFireMultiplier: 1, bonusConnectionChance: 0, effectCaps: { ...DEFAULT_EFFECT_CAPS },
};

const mkChar = (name: Character['name'], description: string, startingWeapons: [string, string], icon: Character['icon']): Character =>
  ({ name, description, startingWeapons, icon, baseStats: {} });

export const CHARACTERS: Character[] = [
  mkChar('Orange Tabby', 'Nine lives? More like eleven with all those extra hearts', ['Life Vessel', 'Mending Charm'], 'lorc/cat'),
  mkChar('Sly Fox', "Where there's smoke, there's this fox causing chaos", ['Flint Spark', 'Blast Powder'], 'caro-asercion/fox'),
  mkChar('Emperor Penguin', 'Wise ruler with oracle-like vision from the frozen throne', ['Crystal Orb', 'Seeker Lens'], 'delapouite/penguin'),
  mkChar('Corgi', 'Needs more space to zoom around. Much more space.', ['Field Stone', 'Growth Seed'], 'delapouite/sitting-dog'),
  mkChar('Axolotl', 'Slippery tide-rider who scoops Echo Matches and turns every Parry into a splash', ['Echo Stone', 'Time Drop'], 'caro-asercion/axolotl'),
  mkChar('Panda', 'Plush, chill, and fearless on the edge - deals double damage at 1 heart', ['Life Vessel', 'Mending Charm'], 'delapouite/panda'),
  mkChar('Cairn Turtle', 'Marks one board spot that grows +10 damage per match on it, and shatters for 2× if skipped 3 times in a row', ['Link Stone', 'Blast Powder'], 'lorc/turtle'),
  mkChar('Ember Tiger', 'Ember-stoking tiger who devours live White-Hot flames right before they ash', ['Flint Spark', 'Echo Stone'], 'delapouite/tiger-head'),
  mkChar('Plump Pig', 'Chromatic virtuoso climbing trait-variety rungs without ever repeating', ['Crystal Orb', 'Chrono Shard'], 'lorc/pig-face'),
  mkChar('Bandit Raccoon', 'Masked forger who turns exact 1-trait near-misses into explosive Contraband heists', ["Fortune's Favor", 'Mending Charm'], 'delapouite/raccoon-head'),
  mkChar('Crafty Platypus', 'Shell-game trickster who flashes new cards before flipping them face-down for rising blind-match chains', ['Echo Stone', "Fortune's Favor"], 'ui/platypus'),
  mkChar('Chill Capybara', 'Voltaic stormcaller who escalates All-Bolt Matches into extra-trait lightning storms', ['Prismatic Ray', 'Seeker Lens'], 'caro-asercion/capybara'),
  mkChar('Sleepy Sloth', 'Slow Stretch napper ramping patience into rapid 3-second follow-up chains', ['Time Drop', 'Chaos Shard'], 'caro-asercion/sloth'),
  mkChar('March Hare', 'Beat-window conductor climbing Harmony inside the pulsing emerald pocket', ['Chrono Shard', 'Echo Stone'], 'delapouite/rabbit'),
  mkChar('Monkey', 'Tap-order trickster whose 1st and 2nd cards count half while the 3rd selected card hits for triple', ["Fortune's Favor", 'Echo Stone'], 'lorc/monkey'),
];

type WpnExtra = Pick<Weapon, 'specialEffect' | 'perLevel' | 'bridgeEffect' | 'maxCount'>;

const mkWpn = (
  id: string, name: string, rarity: WeaponRarity, price: number, description: string,
  shortDescription: string, flavorText: string, icon: Weapon['icon'], effects: Weapon['effects'], extra?: WpnExtra,
): Weapon => ({
  id, name, rarity, level: 1, price, description, shortDescription, flavorText, icon,
  ...(extra?.specialEffect !== undefined ? { specialEffect: extra.specialEffect } : {}),
  effects,
  ...(extra?.perLevel !== undefined ? { perLevel: extra.perLevel } : {}),
  ...(extra?.bridgeEffect !== undefined ? { bridgeEffect: extra.bridgeEffect } : {}),
  ...(extra?.maxCount !== undefined ? { maxCount: extra.maxCount } : {}),
});

const mkBridge = (
  id: string, name: string, price: number, description: string, shortDescription: string,
  flavorText: string, icon: Weapon['icon'], bridgeEffect: NonNullable<Weapon['bridgeEffect']>, maxCount: number,
): Weapon => mkWpn(id, name, 'legendary', price, description, shortDescription, flavorText, icon, {}, {
  specialEffect: 'bridge', perLevel: { bridgeChance: 5 }, bridgeEffect, maxCount,
});

export const SHARED_WEAPONS: Weapon[] = [
  mkWpn('blast-powder', 'Blast Powder', 'common', 8, '10% chance to explode adjacent cards. Destroyed cards give +1 bonus damage and +1 coin each.', 'May explode adjacent cards on match',
    'After matching, each adjacent card (up/down/left/right) has a chance to explode. Exploded cards are destroyed and award +1 bonus damage and +1 coin each.',
    'lorc/bright-explosion', { explosionChance: 10, explosionDamage: 0.25 }, { specialEffect: 'explosive', perLevel: { explosionChance: 5, explosionDamage: 0.25 } }),
  mkWpn('field-stone', 'Field Stone', 'common', 7, '+3 starting board size.', 'Larger starting board',
    'Start each round with more cards on the board. More cards means more possible matches to find.',
    'lorc/field', { fieldSize: 3 }, { perLevel: { fieldSize: 1 } }),
  mkWpn('growth-seed', 'Growth Seed', 'common', 6, '5% chance to expand board on match.', 'Board expands on match',
    'After matching, has a chance to add new cards to the board. A growing board gives you more options and potential matches.',
    'delapouite/card-exchange', { boardGrowthChance: 5 }, { specialEffect: 'boardGrowth', perLevel: { boardGrowthChance: 5 } }),
  mkWpn('flint-spark', 'Flint Spark', 'common', 8, '10% chance to ignite adjacent cards. Burned cards give +1 bonus damage and +1 coin each.', 'May ignite adjacent cards',
    'After matching, adjacent cards may catch fire. Burning cards are destroyed after 0.25 seconds, dealing bonus damage. Fire has a 10% chance to spread to neighbors when a card burns out.',
    'lorc/campfire', { fireSpreadChance: 10, burnDamage: 0.25 }, { specialEffect: 'fire', perLevel: { fireSpreadChance: 5, burnDamage: 0.25 } }),
  mkWpn('life-vessel', 'Life Vessel', 'common', 6, '+1 max health and heals you by 1.', 'Increased max health + heal',
    'Increases your maximum health pool and restores some health. You lose 1 health when picking an invalid match.',
    'lorc/heart-inside', { maxHealth: 1, health: 1 }, { perLevel: { maxHealth: 0.5, health: 0.5 } }),
  mkWpn('mending-charm', 'Mending Charm', 'common', 5, '5% chance to heal on match.', 'Heal on match',
    'After a valid match, has a chance to restore 1 health. Cannot heal above your maximum health.',
    'lorc/shining-heart', { healingChance: 5 }, { specialEffect: 'healing', perLevel: { healingChance: 5 } }),
  mkWpn('crystal-orb', 'Crystal Orb', 'common', 5, '+1 max hints (+1 hint).', 'More hint capacity',
    'Hints highlight a valid match on the board when activated. Earn hints from matches to fill your capacity.',
    'lorc/floating-crystal', { maxHints: 1 }, { perLevel: { maxHints: 1 } }),
  mkWpn('seeker-lens', 'Seeker Lens', 'common', 6, '5% chance to gain hint on match.', 'Gain hints on match',
    "After a valid match, has a chance to gain +1 hint. Use hints to highlight valid matches when you're stuck.",
    'lorc/light-bulb', { hintGainChance: 5 }, { specialEffect: 'hintGain', perLevel: { hintGainChance: 5 } }),
  mkWpn('fortunes-favor', "Fortune's Favor", 'common', 8, '20% chance to gain +1 coin on match.', 'Gain coins on match',
    'Lady Luck smiles upon you, granting bonus coins. Multiple fortunes stack their chances - over 100% guarantees rewards with a chance for more.',
    'lorc/crown-coin', { coinGainChance: 20 }, { specialEffect: 'coinGain', perLevel: { coinGainChance: 5 } }),
  mkWpn('chrono-shard', 'Chrono Shard', 'common', 7, '+15s starting time. Raises time cap.', 'More starting time',
    'Also raises the cap for time gained during matches, making Time Drop weapons more effective.',
    'lorc/hourglass', { startingTime: 15 }, { perLevel: { startingTime: 10 } }),
  mkWpn('time-drop', 'Time Drop', 'common', 6, '5% chance for time gain (+10s). Max 5 triggers per round.', '5% chance for +10s',
    'Time can only increase up to your starting max. Time gains are limited to 5 per round; challenge legendaries can raise that for a round.',
    'lorc/stopwatch', { timeGainChance: 5, timeGainAmount: 10 }, { specialEffect: 'timeGain', perLevel: { timeGainChance: 5, timeGainAmount: 2 } }),
  mkWpn('prismatic-ray', 'Prismatic Ray', 'common', 10, '5% chance to destroy entire row or column. Destroyed cards give +2 bonus damage each.', 'May destroy a row or column',
    'Each laser weapon rolls independently on every match. When triggered, destroys all cards in either a row or column (randomly chosen). Multiple lasers can fire on the same match. Destroyed cards award +2 bonus damage each.',
    'lorc/laser-warning', { laserChance: 5, laserDamage: 0.5 }, { specialEffect: 'laser', perLevel: { laserChance: 5, laserDamage: 0.5 } }),
  mkWpn('chaos-shard', 'Chaos Shard', 'common', 8, '10% chance to ricochet, 5% chain chance.', 'Random ricochet chains',
    'After matching, has a chance to destroy a random card anywhere on the board. Each destroyed card may chain to another random target. Chains can theoretically continue forever with lucky rolls!',
    'lorc/chained-arrow-heads', { ricochetChance: 10, ricochetChainChance: 5, ricochetDamage: 0.25 }, { specialEffect: 'ricochet', perLevel: { ricochetChance: 5, ricochetChainChance: 5, ricochetDamage: 0.25 } }),
  mkWpn('echo-stone', 'Echo Stone', 'common', 8, '5% chance to auto-match an Echo Match — triggering all on-match effects as if you matched it.', 'May auto-match an Echo Match',
    'After matching, has a chance to automatically find and match another valid match on the board. The Echo Match triggers all on-match effects as if you matched it yourself!',
    'lorc/echo-ripples', { echoChance: 5 }, { specialEffect: 'echo', perLevel: { echoChance: 5 } }),
  mkWpn('chain-reaction', 'Chain Reaction', 'legendary', 11, '30% chance for echo to trigger twice (2 additional matches).', 'Echo may match twice',
    'When Echo Stone triggers, has a chance to find and match TWO additional matches instead of one. Creates massive chain reactions with other on-match effects!',
    'lorc/lightning-branches', { chainReactionChance: 30 }, { specialEffect: 'chainReaction', perLevel: { chainReactionChance: 10 }, maxCount: 1 }),
  mkBridge('temporal-rift', 'Temporal Rift', 12, 'On time gain: 25% chance to trigger echo.', 'Time gain triggers echo', 'Bend time, and the echoes of the past return.', 'lorc/time-trap', { trigger: 'onTimeGain', chance: 25, effect: 'triggerEcho' }, 2),
  mkBridge('soul-harvest', 'Soul Harvest', 11, 'On card destruction: 10% chance to heal 1 HP.', 'Destruction heals you', 'Every falling card feeds your life force.', 'lorc/death-note', { trigger: 'onDestruction', chance: 10, effect: 'heal', amount: 1 }, 3),
  mkBridge('cascade-core', 'Cascade Core', 12, 'On echo: 20% chance to set a random card on fire.', 'Echoes ignite cards', 'The ripples of resonance carry flames.', 'lorc/fire-ring', { trigger: 'onEcho', chance: 20, effect: 'fireCard', amount: 1 }, 2),
  mkBridge('fortunes-blessing', "Fortune's Blessing", 11, 'On coin gain: 20% chance to gain +1 hint.', 'Coins reveal hints', 'Wealth brings wisdom to those who seek it.', 'caro-asercion/tarot-10-wheel-of-fortune', { trigger: 'onCoinGain', chance: 20, effect: 'gainHint', amount: 1 }, 3),
  mkBridge('life-link', 'Life Link', 12, 'On health loss: 30% chance to trigger explosion.', 'Damage causes explosion', 'Pain shared is pain doubled for your enemies.', 'lorc/broken-heart', { trigger: 'onHealthLoss', chance: 30, effect: 'explosion' }, 2),
  mkWpn('connector', 'Link Stone', 'common', 8, '15% chance on match to connect two of the matched positions for the rest of the round. Connected cards are destroyed together.', '15% link on match', 'What is joined cannot be undone.', 'lorc/linked-rings', { connectionChance: 15 }, { specialEffect: 'connector', perLevel: { connectionChance: 5 } }),
  mkWpn('web-weaver', 'Web Spinner', 'common', 8, 'Start each round with 1 random connection already placed.', 'Start with 1 link', 'The web is always ready.', 'lorc/cobweb', { startingConnections: 1 }, { specialEffect: 'webWeaver', perLevel: { startingConnections: 1 } }),
  mkWpn('echo-chamber', 'Chrono Tether', 'common', 8, 'Gain +1.5 seconds each time a card is destroyed via a connection.', '+1.5s on linked destroy', 'Time echoes through the links.', 'lorc/resonance', { echoTimeBonusPerLink: 1.5 }, { specialEffect: 'echoChamber', perLevel: { echoTimeBonusPerLink: 0.5 } }),
  mkWpn('neural-network', 'Neural Network', 'legendary', 12, 'When you create a connection, 30% chance to create a second random connection.', '30% bonus link', 'The network grows itself.', 'lorc/brainstorm', { bonusConnectionChance: 30 }, { specialEffect: 'neuralNetwork', perLevel: { bonusConnectionChance: 10 }, maxCount: 1 }),
];

/** Free-Play-only weapon definitions kept separate from Adventure's Armory catalog. */
export const FREE_PLAY_ONLY_DEFINITIONS: Weapon[] = [
  mkWpn('sympathetic-flames', 'Sympathetic Flames', 'rare', 15, 'Cards at connected positions have 2x fire spread chance.', '2x fire on linked', 'Where one burns, all burn.', 'lorc/fire-ring', { linkedFireMultiplier: 2 }, { specialEffect: 'sympatheticFlames' }),
];

export const WEAPONS: Weapon[] = [...SHARED_WEAPONS, ...FREE_PLAY_ONLY_DEFINITIONS];

const LEGACY_TIERS: [string, number][] = [
  ['blast-powder', 2], ['flint-spark', 2], ['mending-charm', 2], ['prismatic-ray', 2], ['echo-stone', 2], ['field-stone', 2],
  ['growth-seed', 2], ['life-vessel', 2], ['crystal-orb', 1], ['seeker-lens', 2], ['fortunes-favor', 2], ['chrono-shard', 2],
  ['time-drop', 2], ['chaos-shard', 2], ['connector', 1], ['web-weaver', 1], ['echo-chamber', 1],
];

const REMOVED_LEGACY_IDS = [
  'fortune-token', 'fortune-token-common', 'fortune-token-rare', 'lucky-charm', 'second-chance', 'second-chance-common',
  'second-chance-rare', 'grace-conduit', 'chaos-conduit', 'scholars-tome', 'scholars-tome-common', 'scholars-tome-rare',
  'wisdom-chain', 'echo-mastery', 'laser-mastery', 'grace-mastery', 'explosion-mastery', 'hint-mastery', 'time-mastery',
  'healing-mastery', 'fire-mastery', 'ricochet-mastery', 'growth-mastery', 'coin-mastery', 'time-trigger-mastery',
  'oracle-eye', 'mystic-sight', 'oracle-eye-common', 'oracle-eye-rare', 'mystic-sight-legendary', 'fortunes-shield',
  'arcane-codex', 'prophets-vision', 'fortunes-eye', 'prismatic-perfection', 'tabula-rasa', 'desperate-measures',
];

const LEGACY_REPLACEMENTS: [string, string, number][] = [
  ['inferno-charge', 'blast-powder', 2], ['ember-heart', 'flint-spark', 2], ['restoration-aura', 'mending-charm', 3],
  ['spectrum-annihilator', 'prismatic-ray', 3], ['resonance-crystal', 'echo-stone', 3], ['golden-touch', 'fortunes-favor', 1],
  ['connector-legendary', 'connector', 2], ['chain-reaction-legendary', 'chain-reaction', 0], ['terra-foundation', 'field-stone', 2],
  ['clairvoyant-sphere', 'crystal-orb', 3], ['temporal-core', 'chrono-shard', 3], ['vital-core', 'life-vessel', 3],
  ['life-bloom', 'growth-seed', 3], ['enlightened-eye', 'seeker-lens', 3], ['hourglass-of-ages', 'time-drop', 3], ['entropy-engine', 'chaos-shard', 2],
];

/** Retired weapon IDs mapped to their replacement weapon + floor tier (`null` if removed). */
export const LEGACY_WEAPON_IDS: Readonly<Record<string, { id: string; tier: number } | null>> = {
  ...Object.fromEntries(LEGACY_TIERS.flatMap(([id, rareTier]) => [[`${id}-common`, { id, tier: 0 }], [`${id}-rare`, { id, tier: rareTier }]])),
  ...Object.fromEntries(REMOVED_LEGACY_IDS.map(id => [id, null])),
  ...Object.fromEntries(LEGACY_REPLACEMENTS.map(([oldId, id, tier]) => [oldId, { id, tier }])),
};

const byRarity = (rarity: WeaponRarity, ids: string[]) => Object.fromEntries(ids.map(id => [id, rarity]));

/** Retired weapon rarities for Workshop tier refunds. */
export const LEGACY_WEAPON_RARITY: Readonly<Record<string, WeaponRarity>> = {
  ...byRarity('common', ['second-chance', 'fortune-token', 'scholars-tome', 'oracle-eye']),
  ...byRarity('epic', [
    'inferno-charge', 'ember-heart', 'lucky-charm', 'restoration-aura', 'spectrum-annihilator', 'resonance-crystal',
    'golden-touch', 'terra-foundation', 'fortunes-shield', 'clairvoyant-sphere', 'arcane-codex', 'temporal-core',
    'vital-core', 'prophets-vision', 'life-bloom', 'enlightened-eye', 'hourglass-of-ages', 'entropy-engine',
  ]),
  ...byRarity('legendary', [
    // Kept here because revenge-linker moved from Free-Play WEAPONS to ADVENTURE_WEAPONS and progress.ts refunds legacy tiers by rarity
    'revenge-linker', 'grace-conduit', 'chaos-conduit', 'wisdom-chain', 'mystic-sight', 'connector-legendary',
    'mystic-sight-legendary', 'chain-reaction-legendary', 'prismatic-perfection', 'tabula-rasa', 'desperate-measures',
  ]),
  'fortunes-eye': 'rare',
  ...Object.fromEntries(Object.entries(LEGACY_WEAPON_IDS).filter(([id, to]) => (to === null ? id.endsWith('-mastery') : id.endsWith('-rare'))).map(([id]) => [id, 'rare' as const])),
};

export const getPlayerWeaponCount = (weaponName: string, playerWeapons: Weapon[]): number =>
  playerWeapons.filter(w => w.name === weaponName).length;

export const canObtainWeapon = (weapon: Weapon, playerWeapons: Weapon[]): boolean =>
  weapon.maxCount === undefined || getPlayerWeaponCount(weapon.name, playerWeapons) < weapon.maxCount;

export const getRandomShopWeapon = (playerWeapons?: Weapon[], round = 5, luck = 0): Weapon => {
  const roll = Math.random(), chances = getRarityChancesForRound(round), luckMult = Math.pow(1.1, luck);
  const legendary = Math.min(chances.legendary * luckMult, 0.5), epic = Math.min(chances.epic * luckMult, 0.5);
  const rarity: WeaponRarity = roll < legendary ? 'legendary' : roll < legendary + epic ? 'epic' : roll < legendary + epic + chances.rare ? 'rare' : 'common';

  let pool = WEAPONS.filter(w => w.rarity === rarity);
  if (playerWeapons) {
    pool = pool.filter(w => canObtainWeapon(w, playerWeapons));
    if (!pool.length) {
      const any = WEAPONS.filter(w => canObtainWeapon(w, playerWeapons));
      pool = any.length ? any : WEAPONS.filter(w => w.rarity === rarity);
    }
  }
  if (!pool.length) pool = WEAPONS.filter(w => w.rarity === 'common');
  if (!pool.length) { console.warn('getRandomShopWeapon: No weapons found for any rarity, using fallback'); return WEAPONS[0]; }
  return pool[Math.floor(Math.random() * pool.length)];
};

export const generateShopWeapons = (count: number, playerWeapons?: Weapon[], round = 5, luck = 0): Weapon[] =>
  Array.from({ length: count }, () => getRandomShopWeapon(playerWeapons, round, luck));

export const getWeaponsByRarity = (rarity: WeaponRarity): Weapon[] => WEAPONS.filter(w => w.rarity === rarity);
export const getCharacterByName = (name: string): Character | undefined => CHARACTERS.find(c => c.name === name);
export const getWeaponByName = (name: string): Weapon | undefined => WEAPONS.find(w => w.name === name);

export const initializePlayer = (id: string, username: string, characterName: string): Player => {
  const character = getCharacterByName(characterName);
  if (!character) throw new Error(`Character ${characterName} not found`);
  const weapons = character.startingWeapons.map(name => {
    const weapon = getWeaponByName(name);
    if (!weapon) throw new Error(`Starting weapon ${name} not found`);
    return weapon;
  });
  return { id, username, character, stats: { ...DEFAULT_PLAYER_STATS, ...character.baseStats }, weapons };
};

export const calculatePlayerTotalStats = (player: Player): PlayerStats => {
  const totalStats: PlayerStats = { ...player.stats, ...(player.stats.effectCaps ? { effectCaps: { ...player.stats.effectCaps } } : {}) };
  const out = totalStats as unknown as Record<string, number>;
  for (const weapon of player.weapons) {
    for (const [key, value] of Object.entries(weapon.effects)) {
      if (key !== 'effectCaps' && typeof value === 'number' && typeof out[key] === 'number') out[key] += value;
    }
  }
  return totalStats;
};

export interface BridgeEffectResult { effect: BridgeEffectType; amount?: number; weaponName: string; }

export const getBridgeWeaponsForTrigger = (trigger: BridgeTriggerType, playerWeapons: Weapon[]): Weapon[] =>
  playerWeapons.filter(w => w.specialEffect === 'bridge' && w.bridgeEffect?.trigger === trigger);

export const rollBridgeEffects = (trigger: BridgeTriggerType, playerWeapons: Weapon[], rng?: () => number): BridgeEffectResult[] => {
  const results: BridgeEffectResult[] = [];
  for (const weapon of getBridgeWeaponsForTrigger(trigger, playerWeapons)) {
    const b = weapon.bridgeEffect;
    if (b && (rng ? rng() : Math.random()) * 100 < b.chance) results.push({ effect: b.effect, amount: b.amount, weaponName: weapon.name });
  }
  return results;
};

export const hasBridgeWeaponsForTrigger = (trigger: BridgeTriggerType, playerWeapons: Weapon[]): boolean =>
  getBridgeWeaponsForTrigger(trigger, playerWeapons).length > 0;
