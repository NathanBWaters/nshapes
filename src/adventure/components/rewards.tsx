/**
 * How anything a player can unlock is named and drawn. The level preview,
 * results screen, unlock reveal and Bounty Board all describe rewards through
 * here, so a new kind of reward is described once.
 */
import React from 'react';
import { View, StyleSheet } from 'react-native';
import Icon, { IconName } from '@/components/Icon';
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
import { getMechanic } from '../data/mechanics';
import { isFighterTrial, unlockablesOf, type Unlockable } from '../data/rewards';
import { DARK } from './ui';

export interface UnlockableDisplay {
  kind: Unlockable['kind'] | 'path' | 'weapon_slot' | 'map_key';
  /** Its name on the unlock reveal */
  name: string;
  /** Its label in a reward row once earned */
  revealed: string;
  /** Shown in a star's reward row while it is still a secret */
  secret: string;
  /** Shown on an unclaimed bounty */
  bountySecret: string;
  icon: IconName;
  headline: string;
  tease: string;
  badge: string | null;
  accent: string;
  /** Drawn as a living fighter instead of the icon */
  fighter?: CharacterName;
  /** Drawn as a weapon relic instead of the icon */
  weapon?: Weapon;
  /** For per-weapon evolutions: the recipient Armory weapon */
  evolutionWeapon?: Weapon;
  /** For wardrobe cosmetics: the cosmetic item def (rendered via CosmeticThumb) */
  cosmeticItem?: CosmeticItemDef;
  /** For wardrobe assets: canonical asset key */
  cosmeticAssetKey?: WardrobeAssetKey;
  /** For weapon_slot unlocks: the new belt slot count (4 or 5) */
  slotNumber?: 4 | 5;
  /** For campaign feature unlocks (coins, workshop, bounties) */
  featureId?: UnlockableFeature;
}

export const describeUnlockable = (u: Unlockable): UnlockableDisplay => {
  switch (u.kind) {
    case 'feature': {
      const f = CAMPAIGN_FEATURES[u.id];
      return {
        kind: u.kind, name: f.name, revealed: f.name, secret: f.secret, bountySecret: f.secret,
        icon: getMechanic(f.mechanic).icon, headline: f.headline, tease: f.tease, badge: f.badge, accent: f.accent ?? DARK.gold,
        featureId: u.id,
      };
    }
    case 'fighter':
      return {
        kind: u.kind, name: u.id, revealed: u.id, secret: 'A new fighter', bountySecret: 'A new fighter',
        icon: getFighter(u.id).icon, headline: 'New fighter unlocked!', tease: 'Someone wants to join your team.',
        badge: 'FIGHTER', accent: DARK.gold, fighter: u.id,
      };
    case 'weapon': {
      const w = getArmoryWeapon(u.id);
      return {
        kind: u.kind, name: w?.name ?? '?', revealed: w?.name ?? '?', secret: 'A new weapon', bountySecret: w?.name ?? 'Armory Weapon',
        icon: w?.icon ?? 'lorc/gems', headline: 'New weapon unlocked!', tease: 'Something new for your Armory.',
        badge: w ? 'WEAPON' : null,
        accent: DARK.gold, weapon: w,
      };
    }
    case 'evolution': {
      const evo = getWeaponEvolution(u.id);
      const parentWeapon = evo ? getArmoryWeapon(evo.weaponId) : undefined;
      const name = evo?.name ?? 'Evolution';
      const lifecycle = evo ? resolveEvolutionLifecycle(evo) : 'permanent';
      const sec = evo ? Math.round(evo.durationMs / 1000) : 18;
      const tease = parentWeapon
        ? lifecycle === 'permanent'
          ? `A permanent evolution awakens for ${parentWeapon.name}!`
          : lifecycle === 'one_shot'
            ? `A one-shot finisher evolution awakens for ${parentWeapon.name}!`
            : `A ${sec}s timed evolution awakens for ${parentWeapon.name}!`
        : lifecycle === 'permanent'
          ? 'A permanent weapon evolution is ready to awaken!'
          : lifecycle === 'one_shot'
            ? 'A one-shot weapon evolution is ready to awaken!'
            : 'A timed weapon evolution is ready to awaken!';
      return {
        kind: u.kind,
        name,
        revealed: parentWeapon ? `${name} (${parentWeapon.name})` : `Evolution: ${name}`,
        secret: 'A weapon evolution',
        bountySecret: parentWeapon ? `${parentWeapon.name} Evo: ${name}` : `Evo: ${name}`,
        icon: evo?.icon ?? 'lorc/crystal-shine',
        headline: 'New evolution unlocked!',
        tease,
        badge: parentWeapon ? `${parentWeapon.name.toUpperCase()} EVOLUTION` : 'WEAPON EVOLUTION',
        accent: evo?.accent ?? '#7C3AED',
        evolutionWeapon: parentWeapon,
      };
    }
    case 'cosmetic': {
      const asset = describeWardrobeAsset(u.id);
      const label = asset?.categoryLabel ?? 'Wardrobe';
      return {
        kind: u.kind,
        name: asset?.name ?? 'New Look',
        revealed: asset ? `${asset.name} (${label})` : 'New Look',
        secret: `A new ${label.toLowerCase()}`,
        bountySecret: asset ? `${asset.name} (${label})` : 'Wardrobe Look',
        icon: asset?.icon ?? 'delapouite/jester-hat',
        headline: 'New look unlocked!',
        tease: asset?.tagline ?? 'Fresh style for your fighter!',
        badge: label.toUpperCase(),
        accent: '#EC4899',
        cosmeticItem: asset?.cosmetic,
        cosmeticAssetKey: u.id,
      };
    }
  }
};

/**
 * Everything a reward unlocks besides its coins. With the player's save, a
 * weapon they already own is shown as what it will be: a free level of it.
 */
export const describeRewardUnlocks = (reward: RewardDef, save?: AdventureSave): UnlockableDisplay[] =>
  unlockablesOf(reward).map(u => {
    const d = describeUnlockable(u);
    return u.kind === 'weapon' && save?.armory.includes(u.id)
      ? { ...d, secret: `${d.name} level-up`, bountySecret: `${d.name} level-up` }
      : d;
  });

/** What kind of side path a level is, in a word or two. */
export const pathKind = (levelId: string): string => {
  const level = getLevel(levelId);
  return level.rules.sandbox ? 'Practice' : isFighterTrial(level) ? 'Fighter trial' : 'Elite path';
};

const describePath = (levelId: string): UnlockableDisplay => {
  const level = getLevel(levelId);
  return {
    kind: 'path', name: level.name, revealed: `${pathKind(levelId)}: ${level.name}`, secret: 'A secret path', bountySecret: 'A secret path',
    icon: 'lorc/treasure-map', headline: 'You found a secret path!', tease: 'Something on the map was hiding from you.',
    badge: `${pathKind(levelId).toUpperCase()} · OFF ${level.branchOf}`, accent: level.rules.sandbox ? '#F5B800' : DARK.gold,
  };
};

const describeWeaponSlot = (slotNumber: 4 | 5): UnlockableDisplay => {
  const ord = slotNumber === 4 ? '4th' : '5th';
  return {
    kind: 'weapon_slot',
    slotNumber,
    name: `${ord} Weapon Slot`,
    revealed: `${ord} Weapon Slot`,
    secret: `${ord} Weapon Slot`,
    bountySecret: `${ord} Weapon Slot`,
    icon: 'lorc/belt-buckles',
    headline: `${ord} Weapon Slot Unlocked!`,
    tease: `Carry ${slotNumber} weapons into every fight — deeper synergies, more evolutions!`,
    badge: `BELT EXPANSION · ${slotNumber} SLOTS`,
    accent: DARK.gold,
  };
};

const describeMapKey = (keyId: string): UnlockableDisplay => {
  const key = getMapKey(keyId);
  const loc = key?.location ?? 'Adventure Trail';
  return {
    kind: 'map_key',
    name: 'Golden Rescue Key',
    revealed: `Golden Key · ${loc}`,
    secret: 'Golden Rescue Key',
    bountySecret: 'Golden Rescue Key',
    icon: 'lorc/padlock',
    headline: 'Golden Rescue Key!',
    tease: 'Unlock a cage and rescue a friend!',
    badge: `GOLDEN KEY · ${loc.toUpperCase()}`,
    accent: DARK.gold,
  };
};

export const describeUnlock = (u: Unlock): UnlockableDisplay => {
  if (u.kind === 'path') return describePath(u.levelId);
  if (u.kind === 'weapon_slot') return describeWeaponSlot(u.slotNumber);
  if (u.kind === 'map_key') return describeMapKey(u.keyId);
  if (u.kind === 'weapon' && u.level !== undefined) {
    const d = describeUnlockable(u);
    return {
      ...d,
      revealed: `${d.name} Lv ${u.level}`,
      headline: `${d.name} is stronger!`,
      tease: 'A weapon you already own levels up.',
      badge: `LEVEL ${u.level}`,
    };
  }
  return describeUnlockable(
    u.kind === 'fighter' ? { kind: 'fighter', id: u.name } : u.kind === 'feature' ? { kind: 'feature', id: u.feature } : u
  );
};

/** The unlocked thing itself: a fighter, a weapon relic, an evolution+weapon badge, or its icon. */
export const UnlockableAvatar: React.FC<{
  display: UnlockableDisplay;
  size: number;
  fighterMood: 'idle' | 'victory';
  iconSize: number;
  iconColor: string;
  interactive?: boolean;
}> = ({ display, size, fighterMood, iconSize, iconColor, interactive }) => {
  if (display.fighter) {
    return <FighterAvatar character={display.fighter} size={size} mood={fighterMood} />;
  }
  if (display.weapon) {
    return <WeaponAvatar weapon={display.weapon} size={size} interactive={interactive} />;
  }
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
  if (display.cosmeticItem) {
    return <CosmeticThumb item={display.cosmeticItem} size={size} />;
  }
  if (display.kind === 'map_key') {
    return <CraftIcon name="key" size={size} />;
  }
  const unlockSticker = display.featureId
    ? NB3_UNLOCK_ICONS[display.featureId]
    : display.kind === 'weapon_slot'
      ? NB3_UNLOCK_ICONS.weapon_slot
      : display.kind === 'path'
        ? NB3_UNLOCK_ICONS.path
        : undefined;
  if (unlockSticker) {
    const dim = Math.max(size, iconSize);
    return (
      <Nb3Image
        source={unlockSticker}
        resizeMode="contain"
        style={{ width: dim, height: dim }}
      />
    );
  }
  return <Icon name={display.icon} size={iconSize} color={iconColor} />;
};

/** A warm papercraft mystery parcel sticker — used wherever a reward or critter is still secret. */
export const Silhouette: React.FC<{ icon: IconName; size?: number; light?: boolean }> = ({ size = 28, light }) => {
  const box = Math.round(size * 1.4);
  const stickerSize = Math.round(size * 1.25);
  return (
    <View
      style={[
        sil.wrap,
        {
          width: box,
          height: box,
          borderRadius: box / 2,
          backgroundColor: light ? '#F3ECE0' : 'rgba(247, 236, 212, 0.16)',
        },
      ]}
    >
      <Nb3Image
        source={NB3_UNLOCK_ICONS.mystery}
        resizeMode="contain"
        style={{ width: stickerSize, height: stickerSize }}
      />
    </View>
  );
};

const sil = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  evoWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  evoDot: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    backgroundColor: '#5B21B6',
    borderRadius: 999,
    padding: 2,
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
});
