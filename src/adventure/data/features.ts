/**
 * Campaign systems that start locked, plus World 1 / World 2 weapon-slot
 * milestones. Adding a feature means adding a row here, its AdventureSave flag,
 * and either `unlockFeature` on a star reward in levels.ts or a `clearLevel`.
 * Grants, reveals, the preview chip and the Field Guide all read this table.
 */
import type { CampaignFeatureDef, UnlockableFeature } from '../types';

/** World boss clears that expand the player's Weapon Belt from 3 -> 4 -> 5 slots. */
export const SLOT_4_UNLOCK_LEVEL_ID = '1-10';
export const SLOT_5_UNLOCK_LEVEL_ID = '2-10';
/** World 3 Boss clear that unlocks the 2nd Adventure Swap Lens Belt Slot. */
export const LENS_SLOT_2_UNLOCK_LEVEL_ID = '3-10';

export interface WeaponSlotMilestoneDef {
  slotNumber: 4 | 5;
  levelId: string;
  badgeLabel: 'W1' | 'W2';
  headline: string;
  tease: string;
  tooltip: string;
}

export const WEAPON_SLOT_MILESTONES: readonly WeaponSlotMilestoneDef[] = [
  {
    slotNumber: 4,
    levelId: SLOT_4_UNLOCK_LEVEL_ID,
    badgeLabel: 'W1',
    headline: '4th Weapon Slot Unlocked!',
    tease: 'Carry 4 weapons into every fight — deeper synergies, more evolutions!',
    tooltip: '4th Weapon Slot — Defeat Commander Clank-Dome (Level 1-10) to unlock!',
  },
  {
    slotNumber: 5,
    levelId: SLOT_5_UNLOCK_LEVEL_ID,
    badgeLabel: 'W2',
    headline: '5th Weapon Slot Unlocked!',
    tease: 'Carry 5 weapons into every fight — unleash full-belt Synergy engines!',
    tooltip: '5th Weapon Slot — Defeat Dr. Web-Plunger (Level 2-10) to unlock!',
  },
];

/** Look up milestone copy for the 4th or 5th weapon slot unlock reveal. */
export const getWeaponSlotMilestone = (slotNumber: 4 | 5): WeaponSlotMilestoneDef =>
  WEAPON_SLOT_MILESTONES[slotNumber === 4 ? 0 : 1];

export const CAMPAIGN_FEATURES: Record<UnlockableFeature, CampaignFeatureDef> = {
  coins: {
    id: 'coins',
    saveFlag: 'coinsUnlocked',
    mechanic: 'coins',
    name: 'Coin Drops',
    secret: 'New ability',
    headline: 'Coin Drops unlocked!',
    tease: 'Matches now drop shiny coins to spend at your Camp Workshop!',
    badge: 'NEW ABILITY UNLOCKED',
  },
  workshop: {
    id: 'workshop',
    saveFlag: 'workshopUnlocked',
    mechanic: 'workshop',
    name: 'The Workshop',
    secret: 'Camp upgrade',
    headline: 'The Workshop unlocked!',
    tease: 'Spend coins at Camp on permanent upgrades and weapon tuning — 100% free refunds anytime!',
    badge: 'NEW ABILITY UNLOCKED',
    clearLevel: '1-3',
    open: { label: 'Open Workshop', destination: { screen: 'camp', tab: 'workshop' } },
  },
  bounties: {
    id: 'bounties',
    saveFlag: 'bountiesUnlocked',
    mechanic: 'bounty_board',
    name: 'Weapon Bounties',
    secret: 'New system',
    headline: 'Bounty Board unlocked!',
    tease: 'Every Armory weapon opens its own Bounties — try new weapons to unlock Evolutions and brand-new gear!',
    badge: 'NEW SYSTEM UNLOCKED',
    accent: '#F59E0B',
    clearLevel: '1-10',
    open: { label: 'View Bounty Board', destination: { screen: 'camp', tab: 'bounties' } },
  },
  swaps: {
    id: 'swaps',
    saveFlag: 'swapsUnlocked',
    mechanic: 'weapon_swaps',
    name: 'Swap Lenses',
    secret: 'New system',
    headline: 'Swap Lenses unlocked!',
    tease: 'Replace one rule on a weapon with a clean Swap Lens — zero clutter, 100% free to move!',
    badge: 'NEW SYSTEM UNLOCKED',
    accent: '#0F766E',
    clearLevel: '3-1',
    open: { label: 'Try Swaps Now!', destination: { screen: 'camp', tab: 'armory' } },
  },
};

export const FEATURES: CampaignFeatureDef[] = Object.values(CAMPAIGN_FEATURES);
