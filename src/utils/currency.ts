/**
 * Unified currency formatting & canonical coin icon for TrioEvo.
 *
 * Rules:
 * - Coins are plain localized integers (e.g. `240`, `1,280`) — NEVER append `¢`.
 * - Every currency pill, badge, price button, and reward counter renders the exact same
 *   canonical gold coin stack asset (`NB3_ASSETS.mapIconCoins`).
 */
import React, { memo } from 'react';
import {
  Image,
  View,
  type ImageSourcePropType,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { NB3_ASSETS } from '@/components/papercraft/nb3Assets';
import { Nb3Image } from '@/components/papercraft/Nb3Image';

export const COIN_ICON_ASSET: ImageSourcePropType = NB3_ASSETS.mapIconCoins;

const HAS_RN_IMAGE =
  typeof Image === 'function' || (typeof Image === 'object' && Image !== null);

const COIN_SIZE_STYLE_CACHE = new Map<number, ImageStyle>();
function getCoinBoxStyle(size: number): ImageStyle {
  let cached = COIN_SIZE_STYLE_CACHE.get(size);
  if (!cached) {
    cached = { width: size, height: size, flexShrink: 0 };
    if (COIN_SIZE_STYLE_CACHE.size < 64) COIN_SIZE_STYLE_CACHE.set(size, cached);
  }
  return cached;
}

export interface FormatCoinsOptions {
  /** Prefix positive amounts with `+` (e.g. `+25`). Negative amounts always keep `-`. */
  signed?: boolean;
}

/**
 * Format a coin quantity as a plain localized integer (e.g. `240`, `1,280`).
 * Never appends a cent (`¢`) symbol.
 */
export function formatCoins(amount: number, opts?: FormatCoinsOptions): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const abs = Math.abs(safe);
  const formatted = abs.toLocaleString('en-US');
  if (safe < 0) return `-${formatted}`;
  if (opts?.signed && safe > 0) return `+${formatted}`;
  return formatted;
}

export interface CoinIconProps {
  size?: number;
  style?: StyleProp<ImageStyle>;
  testID?: string;
  accessibilityLabel?: string;
}

/**
 * Canonical unified coin icon backed by `NB3_ASSETS.mapIconCoins`.
 * Use everywhere currency is shown so World Map, Camp, Workshop, Armory,
 * Bounties, Battle HUD, Results, Cards, and Spire always match 1:1.
 */
export const CoinIcon: React.FC<CoinIconProps> = memo(function CoinIcon({
  size = 16,
  style,
  testID,
  accessibilityLabel,
}) {
  const safeSize = Number.isFinite(size) && size > 0 ? Math.round(size) : 16;
  const box = getCoinBoxStyle(safeSize);
  if (!HAS_RN_IMAGE) {
    return React.createElement(View, {
      testID,
      accessibilityLabel,
      style: [{ width: safeSize, height: safeSize, flexShrink: 0 } as ViewStyle],
    });
  }
  return React.createElement(Nb3Image, {
    source: COIN_ICON_ASSET,
    resizeMode: 'contain',
    accessibilityIgnoresInvertColors: true,
    testID,
    accessibilityLabel,
    accessible: Boolean(accessibilityLabel),
    style: style ? [box, style] : box,
  });
});
