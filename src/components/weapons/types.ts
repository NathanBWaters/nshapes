import React from 'react';
import { renderSvg100, type SvgNode } from '@/components/illustration/primitives';
import { WeaponRarity } from '@/types';
import { COLORS } from '@/utils/colors';

export type WeaponTapStyle =
  | 'explosive'
  | 'arcane'
  | 'chrono'
  | 'vitality'
  | 'laser'
  | 'tome'
  | 'coin'
  | 'connector';

export interface WeaponIllustrationProps {
  name: string;
  rarity?: WeaponRarity;
}

export interface RarityTrimPalette {
  metal: string;
  metalHighlight: string;
  gem: string;
  glow: string;
}

const RARITY_PALETTES: Record<WeaponRarity, RarityTrimPalette> = {
  legendary: { metal: '#F59E0B', metalHighlight: '#FEF08A', gem: '#FFDE00', glow: '#FDE047' },
  epic: { metal: '#9333EA', metalHighlight: '#E9D5FF', gem: '#C084FC', glow: '#D8B4FE' },
  rare: { metal: '#0D9488', metalHighlight: '#99F6E4', gem: COLORS.logicTeal, glow: '#5EEAD4' },
  common: { metal: '#94A3B8', metalHighlight: '#F1F5F9', gem: '#38BDF8', glow: '#BAE6FD' },
};

export function getRarityTrimPalette(rarity: WeaponRarity = 'common'): RarityTrimPalette {
  return RARITY_PALETTES[rarity] ?? RARITY_PALETTES.common;
}

export interface WeaponRelic {
  tapStyle: WeaponTapStyle;
  art: (trim: RarityTrimPalette) => React.ReactElement;
}

export function relic(
  tapStyle: WeaponTapStyle,
  nodes: (trim: RarityTrimPalette) => readonly SvgNode[],
  ink?: string
): WeaponRelic {
  return { tapStyle, art: (trim) => renderSvg100(nodes(trim), ink) };
}
