import React, { useMemo } from 'react';
import type { IconName } from '@/components/Icon';
import { PALETTE } from './tokens';

// Webpack statically bundles every SVG inside `assets/icons/**` as raw text (`type: 'asset/source'`).
const iconCtx = require.context('../../../assets/icons', true, /\.svg$/);

const SVG_SOURCE_CACHE = new Map<string, { viewBox: string; inner: string }>();

function loadIconSvg(name: string): { viewBox: string; inner: string } {
  const cached = SVG_SOURCE_CACHE.get(name);
  if (cached) return cached;

  const tryKey = (iconKey: string): string | null => {
    const reqKey = `./${iconKey}.svg`;
    try {
      const mod = iconCtx(reqKey) as string | { default: string };
      return typeof mod === 'string' ? mod : mod?.default ?? null;
    } catch {
      return null;
    }
  };

  // Handle common alias discrepancies (e.g. `lorc/bear-face` -> `sparker/bear-face` if ever passed)
  let raw = tryKey(name);
  if (!raw && name.includes('/')) {
    const basename = name.split('/').pop() ?? '';
    const matchKey = iconCtx.keys().find((k) => k.endsWith(`/${basename}.svg`));
    if (matchKey) {
      const mod = iconCtx(matchKey) as string | { default: string };
      raw = typeof mod === 'string' ? mod : mod?.default ?? null;
    }
  }
  if (!raw) {
    raw = tryKey('lorc/crossed-swords') ?? '<svg viewBox="0 0 512 512"><circle cx="256" cy="256" r="180" fill="currentColor"/></svg>';
  }

  const vbMatch = raw.match(/viewBox=["']([^"']+)["']/i);
  const viewBox = vbMatch ? vbMatch[1] : '0 0 512 512';
  const inner = raw
    .replace(/^[\s\S]*?<svg[^>]*>/i, '')
    .replace(/<\/svg>\s*$/i, '')
    // Ensure white/black fixed fills from game-icons respect currentColor cleanly when unspecified
    .replace(/fill="#fff"/gi, 'fill="currentColor"')
    .replace(/fill="#ffffff"/gi, 'fill="currentColor"')
    .replace(/fill="#000"/gi, 'fill="currentColor"')
    .replace(/fill="#000000"/gi, 'fill="currentColor"');

  const parsed = { viewBox, inner };
  SVG_SOURCE_CACHE.set(name, parsed);
  return parsed;
}

export interface GameIconProps {
  name: IconName | string;
  size?: number;
  color?: string;
  /** Optional subtle storybook offset ink shadow (default: true). */
  shadow?: boolean;
  shadowColor?: string;
  shadowOffset?: number;
  style?: React.CSSProperties;
}

/**
 * Pure vector TrioEvo icon renderer backed directly by `assets/icons/*.svg` (`ICON_REGISTRY`).
 * Guarantees ZERO raw OS emojis and razor-sharp vector rendering at any 1080×1920 scale.
 */
export const GameIcon: React.FC<GameIconProps> = ({
  name,
  size = 32,
  color = PALETTE.slateCharcoal,
  shadow = true,
  shadowColor = 'rgba(18, 18, 18, 0.42)',
  shadowOffset = Math.max(1.5, size * 0.05),
  style,
}) => {
  const { viewBox, inner } = useMemo(() => loadIconSvg(String(name)), [name]);

  return (
    <span
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        flexShrink: 0,
        ...style,
      }}
    >
      {shadow && (
        <svg
          width={size}
          height={size}
          viewBox={viewBox}
          style={{
            position: 'absolute',
            left: shadowOffset,
            top: shadowOffset,
            color: shadowColor,
            fill: shadowColor,
            pointerEvents: 'none',
          }}
          dangerouslySetInnerHTML={{ __html: inner }}
        />
      )}
      <svg
        width={size}
        height={size}
        viewBox={viewBox}
        style={{
          position: 'relative',
          color,
          fill: color,
          display: 'block',
        }}
        dangerouslySetInnerHTML={{ __html: inner }}
      />
    </span>
  );
};
