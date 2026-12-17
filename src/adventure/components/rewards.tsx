/**
 * Canonical unlock naming & avatar rendering shared by LevelPreview, LevelResults,
 * UnlockReveal, FieldGuide, CritterGallery, and BountyBoard.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { CraftIcon, Nb3Image, NB3_UNLOCK_ICONS } from '@/components/papercraft';
import { FighterAvatar } from '@/components/fighters';
import { CosmeticThumb } from '@/components/wardrobe/CosmeticThumb';
import { WeaponAvatar } from '@/components/weapons';
import { describeWardrobeAsset, type WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import type { CosmeticItemDef } from '@/rig/types';
import { COLORS } from '@/utils/colors';
import type { CharacterName, Weapon } from '@/types';
import type { AdventureSave, RewardDef, UnlockableFeature } from '../types';
import type { Unlock } from '../progress';
import { getFighter } from '../data/fighters';
import { getArmoryWeapon } from '../data/armory';
import { getWeaponEvolution } from '../data/evolutions';
import { resolveEvolutionLifecycle } from '../ui/evolutionViewModel';
import { CAMPAIGN_FEATURES } from '../data/features';
import { getLevel } from '../data/levels';
import { getMapKey } from '../data/mapKeys';
import { MECHANICS, getMechanic } from '../data/mechanics';
import { isFighterTrial, unlockablesOf, type Unlockable } from '../data/rewards';
import { getSwapLens } from '../swaps/catalog';
import type { SwapLensDef } from '../swaps/types';
import { DARK } from './ui';

export interface UnlockableDisplay {
  kind: Unlockable['kind'] | 'path' | 'weapon_slot' | 'map_key' | 'swap_lens' | 'lens_slot';
  name: string;
  revealed: string;
  secret: string;
  bountySecret: string;
  icon: IconName;
  headline: string;
  tease: string;
  badge: string | null;
  accent: string;
  fighter?: CharacterName;
  weapon?: Weapon;
  evolutionWeapon?: Weapon;
  cosmeticItem?: CosmeticItemDef;
  cosmeticAssetKey?: WardrobeAssetKey;
  slotNumber?: 4 | 5;
  featureId?: UnlockableFeature;
  /** For swap_lens unlocks: canonical Swap Lens definition */
  swapLens?: SwapLensDef;
  /** For lens_slot unlocks: the new lens belt slot count (2) */
  lensSlotNumber?: 2;
}

const LENS_SLOT_BADGE: Record<SwapLensDef['slot'], string> = {
  base_trigger: 'TRIGGER SWAP LENS',
  evo_condition: 'EVOLUTION SWAP LENS',
  trait: 'TRAIT SWAP LENS',
};

const describeSwapLens = (lensId: string): UnlockableDisplay => {
  const lens = getSwapLens(lensId);
  const name = lens?.name ?? 'Swap Lens';
  const accent = lens?.accent ?? '#0F766E';
  return {
    kind: 'swap_lens',
    name,
    revealed: name,
    secret: 'A Swap Lens',
    bountySecret: name,
    icon: lens?.icon ?? 'lorc/spectacle-lenses',
    headline: 'New Swap Lens unlocked!',
    tease: 'A new Swap Lens — replaces one rule on a weapon, 100% free to move!',
    badge: lens ? LENS_SLOT_BADGE[lens.slot] : 'SWAP LENS',
    accent,
    swapLens: lens,
  };
};

export const describeUnlockable = (u: Unlockable): UnlockableDisplay => {
  switch (u.kind) {
    case 'feature': {
      const f = CAMPAIGN_FEATURES[u.id];
      const mech = MECHANICS[f.mechanic] ?? getMechanic(f.mechanic);
      return {
        kind: u.kind, name: f.name, revealed: f.name, secret: 'New Unlock', bountySecret: 'New Unlock',
        icon: mech.icon, headline: f.headline, tease: f.tease,
        badge: f.badge, accent: f.accent ?? DARK.gold, featureId: u.id,
      };
    }
    case 'fighter':
      return {
        kind: u.kind, name: u.id, revealed: u.id, secret: 'Mystery Friend', bountySecret: 'Mystery Friend',
        icon: getFighter(u.id).icon, headline: 'New fighter unlocked!', tease: 'Someone wants to join your team.',
        badge: 'FIGHTER', accent: DARK.gold, fighter: u.id,
      };
    case 'weapon': {
      const w = getArmoryWeapon(u.id);
      return {
        kind: u.kind, name: w?.name ?? '?', revealed: w?.name ?? '?', secret: 'Mystery Weapon',
        bountySecret: 'Mystery Weapon', icon: w?.icon ?? 'lorc/gems',
        headline: 'New weapon unlocked!', tease: 'Something new for your Armory.',
        badge: w ? 'WEAPON' : null, accent: DARK.gold, weapon: w,
      };
    }
    case 'evolution': {
      const evo = getWeaponEvolution(u.id);
      const parentWeapon = evo ? getArmoryWeapon(evo.weaponId) : undefined;
      const name = evo?.name ?? 'Evolution';
      const lifecycle = evo ? resolveEvolutionLifecycle(evo) : 'permanent';
      const sec = evo ? Math.round(evo.durationMs / 1000) : 18;
      const tease = parentWeapon
        ? lifecycle === 'permanent' ? `A permanent evolution awakens for ${parentWeapon.name}!`
          : lifecycle === 'one_shot' ? `A one-shot finisher evolution awakens for ${parentWeapon.name}!`
            : `A ${sec}s timed evolution awakens for ${parentWeapon.name}!`
        : lifecycle === 'permanent' ? 'A permanent weapon evolution is ready to awaken!'
          : lifecycle === 'one_shot' ? 'A one-shot weapon evolution is ready to awaken!'
            : 'A timed weapon evolution is ready to awaken!';
      return {
        kind: u.kind, name,
        revealed: parentWeapon ? `${name} (${parentWeapon.name})` : `Evolution: ${name}`,
        secret: 'Mystery Evolution',
        bountySecret: 'Mystery Evolution',
        icon: evo?.icon ?? 'lorc/crystal-shine', headline: 'New evolution unlocked!', tease,
        badge: parentWeapon ? `${parentWeapon.name.toUpperCase()} EVOLUTION` : 'WEAPON EVOLUTION',
        accent: evo?.accent ?? '#7C3AED', evolutionWeapon: parentWeapon,
      };
    }
    case 'cosmetic': {
      const asset = describeWardrobeAsset(u.id);
      const label = asset?.categoryLabel ?? 'Look';
      return {
        kind: u.kind, name: asset?.name ?? 'New Look',
        revealed: asset ? `${asset.name} (${label})` : 'New Look',
        secret: `Mystery ${label}`,
        bountySecret: `Mystery ${label}`,
        icon: asset?.icon ?? 'delapouite/jester-hat', headline: 'New look unlocked!',
        tease: asset?.tagline ?? 'Fresh style for your fighter!',
        badge: label.toUpperCase(), accent: '#EC4899',
        cosmeticItem: asset?.cosmetic, cosmeticAssetKey: u.id,
      };
    }
    case 'swap_lens':
      return describeSwapLens(u.id);
  }
};

export const describeRewardUnlocks = (reward: RewardDef, _save?: AdventureSave): UnlockableDisplay[] =>
  unlockablesOf(reward).map(u => describeUnlockable(u));

export const pathKind = (levelId: string): string => {
  const level = getLevel(levelId);
  return level.rules.sandbox ? 'Practice' : isFighterTrial(level) ? 'Fighter trial' : 'Elite path';
};

const describeLensSlot = (slotNumber: 2): UnlockableDisplay => ({
  kind: 'lens_slot',
  lensSlotNumber: slotNumber,
  name: `${slotNumber}nd Swap Lens Slot`,
  revealed: `${slotNumber}nd Swap Lens Slot`,
  secret: `${slotNumber}nd Swap Lens Slot`,
  bountySecret: `${slotNumber}nd Swap Lens Slot`,
  icon: 'lorc/spectacle-lenses',
  headline: `${slotNumber}nd Swap Lens Slot Unlocked!`,
  tease: 'Equip 2 Swap Lenses across your weapon belt at the same time!',
  badge: `LENS EXPANSION · ${slotNumber} SLOTS`,
  accent: '#0F766E',
});

export const describeUnlock = (u: Unlock): UnlockableDisplay => {
  if (u.kind === 'path') {
    const level = getLevel(u.levelId);
    const kindLabel = pathKind(u.levelId);
    return {
      kind: 'path', name: level.name, revealed: `${kindLabel}: ${level.name}`, secret: 'A secret path', bountySecret: 'A secret path',
      icon: 'lorc/treasure-map', headline: 'You found a secret path!', tease: 'Something on the map was hiding from you.',
      badge: `${kindLabel.toUpperCase()} · OFF ${level.branchOf}`, accent: level.rules.sandbox ? '#F5B800' : DARK.gold,
    };
  }
  if (u.kind === 'weapon_slot') {
    const ord = u.slotNumber === 4 ? '4th' : '5th';
    const label = `${ord} Weapon Slot`;
    return {
      kind: 'weapon_slot', slotNumber: u.slotNumber, name: label, revealed: label, secret: label, bountySecret: label,
      icon: 'lorc/belt-buckles', headline: `${label} Unlocked!`,
      tease: `Carry ${u.slotNumber} weapons into every fight — deeper synergies, more evolutions!`,
      badge: `BELT EXPANSION · ${u.slotNumber} SLOTS`, accent: DARK.gold,
    };
  }
  if (u.kind === 'map_key') {
    const loc = getMapKey(u.keyId)?.location ?? 'Adventure Trail';
    return {
      kind: 'map_key', name: 'Golden Rescue Key', revealed: `Golden Key · ${loc}`,
      secret: 'Golden Rescue Key', bountySecret: 'Golden Rescue Key', icon: 'lorc/padlock',
      headline: 'Golden Rescue Key!', tease: 'Unlock a cage and rescue a friend!',
      badge: `GOLDEN KEY · ${loc.toUpperCase()}`, accent: DARK.gold,
    };
  }
  if (u.kind === 'swap_lens') return describeSwapLens(u.id);
  if (u.kind === 'lens_slot') return describeLensSlot(u.slotNumber);
  if (u.kind === 'weapon' && u.level !== undefined) {
    const d = describeUnlockable(u);
    return { ...d, revealed: `${d.name} Lv ${u.level}`, headline: `${d.name} is stronger!`, tease: 'A weapon you already own levels up.', badge: `LEVEL ${u.level}` };
  }
  return describeUnlockable(
    u.kind === 'fighter' ? { kind: 'fighter', id: u.name } : u.kind === 'feature' ? { kind: 'feature', id: u.feature } : u
  );
};

export const UnlockableAvatar: React.FC<{
  display: UnlockableDisplay; size: number; fighterMood: 'idle' | 'victory';
  iconSize: number; iconColor: string; interactive?: boolean;
}> = ({ display, size, fighterMood, iconSize, iconColor, interactive }) => {
  if (display.fighter) return <FighterAvatar character={display.fighter} size={size} mood={fighterMood} />;
  if (display.weapon) return <WeaponAvatar weapon={display.weapon} size={size} interactive={interactive} />;
  if (display.evolutionWeapon) {
    return (
      <View style={sil.evoWrap}>
        <WeaponAvatar weapon={display.evolutionWeapon} size={size} interactive={interactive} />
        <View style={sil.evoDot}>
          <Icon name="lorc/crystal-shine" size={Math.max(9, Math.round(size * 0.44))} color={COLORS.actionYellow} />
        </View>
      </View>
    );
  }
  if (display.cosmeticItem) return <CosmeticThumb item={display.cosmeticItem} size={size} />;
  if (display.swapLens) {
    const chipSize = Math.max(20, size);
    return (
      <View
        style={[
          sil.lensBadge,
          {
            width: chipSize,
            height: chipSize,
            borderRadius: chipSize / 2,
            borderColor: display.accent,
          },
        ]}
      >
        <Icon name={display.icon} size={Math.max(12, Math.round(chipSize * 0.62))} color={display.accent} noShadow />
      </View>
    );
  }
  if (display.kind === 'map_key') return <CraftIcon name="key" size={size} />;
  const unlockSticker =
    display.featureId && display.featureId in NB3_UNLOCK_ICONS
      ? NB3_UNLOCK_ICONS[display.featureId as keyof typeof NB3_UNLOCK_ICONS]
      : display.kind === 'weapon_slot' ? NB3_UNLOCK_ICONS.weapon_slot
        : display.kind === 'path' ? NB3_UNLOCK_ICONS.path
          : undefined;
  if (unlockSticker) {
    const dim = Math.max(size, iconSize);
    return <Nb3Image source={unlockSticker} resizeMode="contain" style={{ width: dim, height: dim }} />;
  }
  return <Icon name={display.icon} size={iconSize} color={iconColor} />;
};

export const Silhouette: React.FC<{ icon: IconName; size?: number; light?: boolean }> = ({ size = 28, light }) => {
  const box = Math.round(size * 1.4);
  const stickerSize = Math.round(size * 1.25);
  return (
    <View style={[sil.wrap, { width: box, height: box, borderRadius: box / 2, backgroundColor: light ? '#F3ECE0' : 'rgba(247, 236, 212, 0.16)' }]}>
      <Nb3Image source={NB3_UNLOCK_ICONS.mystery} resizeMode="contain" style={{ width: stickerSize, height: stickerSize }} />
    </View>
  );
};

const sil = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  evoWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  evoDot: { position: 'absolute', right: -3, bottom: -3, backgroundColor: '#5B21B6', borderRadius: 999, padding: 2, borderWidth: 1, borderColor: '#FFFFFF' },
  lensBadge: {
    backgroundColor: '#CCFBF1',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
