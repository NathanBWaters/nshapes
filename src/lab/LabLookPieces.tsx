/** A look in pictures: one piece, and how a hero is dressed in all of it. Shared by the camp and the summit. */
import React from 'react';
import Icon from '@/components/Icon';
import { CosmeticThumb } from '@/components/wardrobe/CosmeticThumb';
import { EyeFaceThumb } from '@/components/wardrobe/wardrobeShared';
import { resolveRigCharacterId } from '@/rig';
import { CHARACTERS_BY_ID } from '@/rig/characters';
import { describeWardrobeAsset, type WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import type { WardrobeLoadout } from '@/rig/types';
import type { CharacterName } from '@/types';
import type { LabLook } from './looks';

export const LookPiece: React.FC<{ piece: WardrobeAssetKey; hero: CharacterName; size: number }> = ({ piece, hero, size }) => {
  const d = describeWardrobeAsset(piece), rig = resolveRigCharacterId(hero);
  if (!d) return null;
  if (d.cosmetic) return <CosmeticThumb item={d.cosmetic} colors={d.cosmetic.defaultColors} size={size} />;
  if (d.eyeStyle && rig) return <EyeFaceThumb character={CHARACTERS_BY_ID[rig]} eyeStyle={d.eyeStyle.id} size={Math.round(size * 0.86)} />;
  return <Icon name={d.icon} size={Math.round(size * 0.62)} color="#B45309" noShadow />;
};

/** One piece on top of what the hero wears, or off again. */
export function withPiece(base: WardrobeLoadout, piece: WardrobeAssetKey, on: boolean): WardrobeLoadout {
  const d = describeWardrobeAsset(piece);
  if (d?.slot) {
    const { [d.slot]: _dye, ...swatches } = base.swatches ?? {};
    return { ...base, [d.slot]: on ? d.id : null, swatches };
  }
  if (d?.eyeStyle) return { ...base, eyeStyle: on ? d.eyeStyle.id : 'default' };
  if (d?.emote) return { ...base, favoriteEmoteId: on ? d.id : null };
  return base;
}

export function wears(loadout: WardrobeLoadout | undefined, piece: WardrobeAssetKey): boolean {
  const d = describeWardrobeAsset(piece);
  if (!d || !loadout) return false;
  return d.slot ? loadout[d.slot] === d.id : d.eyeStyle ? loadout.eyeStyle === d.id : loadout.favoriteEmoteId === d.id;
}

/** The whole look and nothing else, in the hero's own coat. Where two pieces want one place, the first has it. */
export function dressedIn(look: LabLook, base: WardrobeLoadout): WardrobeLoadout {
  const bare: WardrobeLoadout = {
    eyeStyle: base.eyeStyle, favoriteEmoteId: base.favoriteEmoteId,
    ...(base.coat ? { coat: base.coat } : {}), ...(base.iris ? { iris: base.iris } : {}),
  };
  return [...look.pieces].reverse().reduce((acc, piece) => withPiece(acc, piece, true), bare);
}
