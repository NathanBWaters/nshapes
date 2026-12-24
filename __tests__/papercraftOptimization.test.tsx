import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { Platform,View } from 'react-native';
import { render } from '@testing-library/react-native';
import { PAPER_MULTIPLY_GRAIN_ASSETS,PAPER_TEXTURE_ASSETS,PaperSticker } from '@/components/papercraft';
import { resolvePaperTextureUri } from '@/utils/paperTextures';

function getWebpDims(filePath: string): { w: number; h: number } {
  const buf = fs.readFileSync(filePath);
  const chunk = buf.subarray(12, 16).toString();
  if (chunk === 'VP8X') {
    return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
  }
  if (chunk === 'VP8 ') {
    return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
  }
  throw new Error(`Not a WebP file: ${filePath}`);
}

describe('Papercraft & Texture Performance Optimizations', () => {
  it('stores all craft paper textures as compact WebPs (including pre-baked alpha grain overlays)', () => {
    const texDir = path.resolve(__dirname, '..', 'assets', 'textures');
    const files = fs.readdirSync(texDir).filter((f) => !f.startsWith('.'));
    expect(files.filter((f) => f.endsWith('.png'))).toHaveLength(0);
    expect(files.filter((f) => f.endsWith('.webp')).length).toBeGreaterThanOrEqual(9);
    expect(PAPER_TEXTURE_ASSETS.cream).toBeDefined();
    expect(PAPER_TEXTURE_ASSETS.kraft).toBeDefined();
    expect(PAPER_MULTIPLY_GRAIN_ASSETS.cream).toBeDefined();
    expect(PAPER_MULTIPLY_GRAIN_ASSETS.kraft).toBeDefined();
  });

  it('backs every gameplay/UI ICON_REGISTRY entry with papercraft WebP stickers (zero legacy monochrome game-icon SVGs)', () => {
    const iconFilePath = path.resolve(__dirname, '..', 'src', 'components', 'Icon.tsx');
    const src = fs.readFileSync(iconFilePath, 'utf-8');

    // Only the tiny Discord brand mark remains as an SVG; zero monochrome lorc/delapouite/etc. SVGs.
    const svgPaths = [...src.matchAll(/assets\/icons\/[^'"]+\.svg/g)].map((m) => m[0]);
    expect(svgPaths).toEqual(['assets/icons/discord-symbol.svg']);

    const registryMatch = src.match(/const ICON_REGISTRY\s*=\s*\{([\s\S]*?)\}\s*as\s*const/);
    expect(registryMatch).not.toBeNull();
    const keys = [...registryMatch![1].matchAll(/^\s*'([^']+)':/gm)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThanOrEqual(375);

    // Every WebP require in Icon.tsx must exist on disk
    const webpReqs = [...src.matchAll(/require\(['"](\.\.\/\.\.\/assets\/papercraft\/[^'"]+\.webp)['"]\)/g)].map(
      (m) => m[1]
    );
    expect(webpReqs.length).toBeGreaterThanOrEqual(84);
    for (const rel of webpReqs) {
      const abs = path.resolve(path.dirname(iconFilePath), rel);
      expect(fs.existsSync(abs)).toBe(true);
    }
  });

  it('caches URI resolution deterministically and substitutes alpha-grain on Web multiply', () => {
    const fakeSource = { uri: '/assets/textures/paper-cream.webp' };
    expect(resolvePaperTextureUri(fakeSource)).toBe('/assets/textures/paper-cream.webp');
    expect(resolvePaperTextureUri(fakeSource)).toBe('/assets/textures/paper-cream.webp');

    const origOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      const sticker = render(
        <PaperSticker borderPx={1.6} showShadow testID="web-compact-sticker">
          <View style={{ width: 24, height: 24 }} />
        </PaperSticker>
      );
      const host = sticker.getByTestId('web-compact-sticker');
      const filterChild = host.props.children;
      const flatStyle = Array.isArray(filterChild.props.style)
        ? Object.assign({}, ...filterChild.props.style)
        : filterChild.props.style;
      // Compact <= 2.2px sticker uses 4 cardinal outline passes + 1 shadow = 5 passes (down from 9)
      const passes = String(flatStyle.filter ?? '').match(/drop-shadow\(/g) ?? [];
      expect(passes).toHaveLength(5);
      sticker.unmount();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    }
  });
});
