import React, { memo } from 'react';
import { ELEMENTAL_COMBAT_WEAPON_RELICS } from './illustrations/ElementalCombatWeapons';
import { MYSTIC_NATURE_CHRONO_WEAPON_RELICS } from './illustrations/MysticNatureChronoWeapons';
import { TOMES_COINS_LINKS_RELICS_WEAPON_RELICS } from './illustrations/TomesCoinsLinksRelicsWeapons';
import { ADVENTURE_UTILITY_WEAPON_RELICS } from './illustrations/AdventureUtilityWeapons';
import { ADVENTURE_TRICK_WEAPON_RELICS } from './illustrations/AdventureTrickWeapons';
import { ADVENTURE_GAMBLE_WEAPON_RELICS } from './illustrations/AdventureGambleWeapons';
import {
  WeaponIllustrationProps,
  WeaponRelic,
  WeaponTapStyle,
  getRarityTrimPalette,
  relic,
} from './types';

const WEAPON_RELICS: Record<string, WeaponRelic> = {
  ...ELEMENTAL_COMBAT_WEAPON_RELICS,
  ...MYSTIC_NATURE_CHRONO_WEAPON_RELICS,
  ...TOMES_COINS_LINKS_RELICS_WEAPON_RELICS,
  ...ADVENTURE_UTILITY_WEAPON_RELICS,
  ...ADVENTURE_TRICK_WEAPON_RELICS,
  ...ADVENTURE_GAMBLE_WEAPON_RELICS,
};

const GENERIC_GEM_RELIC = relic('arcane', (t) => [
  ['c', 50, 52, 34, t.glow, undefined, { opacity: 0.22 }],
  ['pg', '50,14 80,40 68,82 32,82 20,40', t.metal, 3.2],
  ['pg', '50,22 72,42 62,74 38,74 28,42', t.gem, 2.6],
  ['pg', '50,22 72,42 50,48 28,42', t.metalHighlight, undefined, { opacity: 0.75 }],
  ['p', 'M 38 35 L 47 28', 'none', 3, { stroke: '#FFFFFF' }],
]);

export const ALL_CUSTOM_WEAPON_NAMES: readonly string[] = Object.keys(WEAPON_RELICS);

export function hasWeaponArtwork(weaponName: string | null | undefined): weaponName is string {
  return Boolean(weaponName && Object.prototype.hasOwnProperty.call(WEAPON_RELICS, weaponName));
}

const getWeaponRelic = (weaponName: string): WeaponRelic =>
  hasWeaponArtwork(weaponName) ? WEAPON_RELICS[weaponName] : GENERIC_GEM_RELIC;

export function getWeaponTapStyle(weaponName: string): WeaponTapStyle {
  return getWeaponRelic(weaponName).tapStyle;
}

export const WeaponArtwork: React.FC<WeaponIllustrationProps> = memo(function WeaponArtwork({
  name,
  rarity = 'common',
}) {
  return getWeaponRelic(name).art(getRarityTrimPalette(rarity));
});
