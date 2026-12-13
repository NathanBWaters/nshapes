import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { render } from '@testing-library/react-native';
import {
  CorrugatedPedestal,
  CorrugatedStrip,
  NB3_ASSETS,
  NB3_BATTLE_UI_ASSETS,
  NB3_BATTLE_UI_SLICES,
  NB3_ENV_ASSETS,
  NB3_HUB_ASSETS,
  NB3_HUB_SLICES,
  NB3_PASSIVE_ICONS,
  NB3_SLICES,
  NB3_SUMMIT_ASSETS,
  NB3_SUMMIT_SLICES,
  NB3_UNLOCK_ICONS,
  NB3_WEAPON_ICONS,
  NB3_WEAPON_ICONS_HD,
  Nb3Image,
  NineSlicePlate,
  PAPER_MULTIPLY_GRAIN_ASSETS,
  PAPER_TEXTURE_ASSETS,
  PaperRibbon,
  PaperSticker,
  PaperSurface,
  PaperTextureLayer,
  PaperTitle,
  PassiveArtIcon,
  StitchedButton,
  TheaterCurtain,
  TornBanner,
  WeaponArtIcon,
} from '@/components/papercraft';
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

  it('keeps every 9-slice inset strictly within the optimized WebP asset bounds', () => {
    const root = path.resolve(__dirname, '..', 'assets', 'papercraft');
    const checks: { file: string; slice: { top: number; right: number; bottom: number; left: number } }[] = [
      { file: 'home-card-summit.webp', slice: NB3_SLICES.homeCardSummit.slice },
      { file: 'home-card-freeplay.webp', slice: NB3_SLICES.homeCardFreeplay.slice },
      { file: 'home-pill-roguelike.webp', slice: NB3_SLICES.homePillRoguelike.slice },
      { file: 'map-play-btn-gold.webp', slice: NB3_SLICES.mapPlayBtnGold.slice },
      { file: 'map-coach-note.webp', slice: NB3_SLICES.mapCoachNote.slice },
      { file: 'briefing-clipboard-shell.webp', slice: NB3_BATTLE_UI_SLICES.briefingClipboardShell.slice },
      { file: 'briefing-sheet-cream.webp', slice: NB3_BATTLE_UI_SLICES.briefingSheetCream.slice },
      { file: 'briefing-header-sage.webp', slice: NB3_BATTLE_UI_SLICES.briefingHeaderSage.slice },
      { file: 'briefing-weapon-card.webp', slice: NB3_BATTLE_UI_SLICES.briefingWeaponCard.slice },
      { file: 'briefing-weapon-card-selected.webp', slice: NB3_BATTLE_UI_SLICES.briefingWeaponCardSelected.slice },
      { file: 'briefing-goal-card.webp', slice: NB3_BATTLE_UI_SLICES.briefingGoalCard.slice },
      { file: 'briefing-torn-gold.webp', slice: NB3_BATTLE_UI_SLICES.briefingTornGold.slice },
      { file: 'briefing-rules-ribbon.webp', slice: NB3_BATTLE_UI_SLICES.briefingRulesRibbon.slice },
      { file: 'briefing-fight-plaque.webp', slice: NB3_BATTLE_UI_SLICES.briefingFightPlaque.slice },
      { file: 'briefing-fight-stapled.webp', slice: NB3_BATTLE_UI_SLICES.briefingFightStapled.slice },
      { file: 'battle-hp-frame.webp', slice: NB3_BATTLE_UI_SLICES.battleHpFrame.slice },
      { file: 'battle-hud-pill.webp', slice: NB3_BATTLE_UI_SLICES.battleHudPill.slice },
      { file: 'hub-lb-header-gold.webp', slice: NB3_HUB_SLICES.lbHeaderGold.slice },
      { file: 'hub-lb-footer-riveted.webp', slice: NB3_HUB_SLICES.lbFooterRiveted.slice },
      { file: 'hub-lb-code-tape.webp', slice: NB3_HUB_SLICES.lbCodeTape.slice },
      { file: 'hub-wardrobe-header-gold.webp', slice: NB3_HUB_SLICES.wardrobeHeaderGold.slice },
      { file: 'hub-wardrobe-swatch-tray.webp', slice: NB3_HUB_SLICES.wardrobeSwatchTray.slice },
      { file: 'hub-workbench-header.webp', slice: NB3_HUB_SLICES.workbenchHeader.slice },
      { file: 'hub-card-cream.webp', slice: NB3_HUB_SLICES.cardCream.slice },
      { file: 'hub-card-equipped.webp', slice: NB3_HUB_SLICES.cardEquipped.slice },
      { file: 'hub-card-locked.webp', slice: NB3_HUB_SLICES.cardLocked.slice },
      { file: 'hub-pill-gold.webp', slice: NB3_HUB_SLICES.pillGold.slice },
      { file: 'hub-pill-teal.webp', slice: NB3_HUB_SLICES.pillTeal.slice },
      { file: 'hub-tab-gold.webp', slice: NB3_HUB_SLICES.tabGold.slice },
      { file: 'hub-tab-dark.webp', slice: NB3_HUB_SLICES.tabDark.slice },
      { file: 'hub-ribbon-new-red.webp', slice: NB3_HUB_SLICES.ribbonNewRed.slice },
      { file: 'summit-hub-bg.webp', slice: NB3_SUMMIT_SLICES.hubBg.slice },
      { file: 'summit-hub-cta-gold.webp', slice: NB3_SUMMIT_SLICES.hubCtaGold.slice },
      { file: 'summit-asc-card.webp', slice: NB3_SUMMIT_SLICES.ascCard.slice },
      { file: 'summit-gear-ribbon.webp', slice: NB3_SUMMIT_SLICES.gearRibbon.slice },
      { file: 'summit-tab-active.webp', slice: NB3_SUMMIT_SLICES.tabActive.slice },
      { file: 'summit-tab-inactive.webp', slice: NB3_SUMMIT_SLICES.tabInactive.slice },
      { file: 'summit-ranks-gold.webp', slice: NB3_SUMMIT_SLICES.ranksGold.slice },
      { file: 'summit-briefing-frame.webp', slice: NB3_SUMMIT_SLICES.briefingFrame.slice },
      { file: 'summit-parry-card.webp', slice: NB3_SUMMIT_SLICES.parryCard.slice },
      { file: 'summit-trick-strip.webp', slice: NB3_SUMMIT_SLICES.trickStrip.slice },
      { file: 'summit-ribbon-teal.webp', slice: NB3_SUMMIT_SLICES.ribbonTeal.slice },
      { file: 'summit-act-ribbon.webp', slice: NB3_SUMMIT_SLICES.actRibbon.slice },
      { file: 'summit-tile-battle.webp', slice: NB3_SUMMIT_SLICES.roomTile.slice },
      { file: 'summit-tile-shop.webp', slice: NB3_SUMMIT_SLICES.roomTile.slice },
    ];

    for (const { file, slice } of checks) {
      const { w, h } = getWebpDims(path.join(root, file));
      expect(slice.left + slice.right).toBeLessThan(w - 4);
      expect(slice.top + slice.bottom).toBeLessThan(h - 4);
    }

    // Verify all 324 NB3 registry entries are defined (including 60 dual-tier HD hero weapons + 8 world transit/healing stickers)
    expect(Object.keys(NB3_ASSETS)).toHaveLength(37);
    expect(Object.keys(NB3_BATTLE_UI_ASSETS)).toHaveLength(22);
    expect(Object.keys(NB3_ENV_ASSETS)).toHaveLength(21);
    expect(Object.keys(NB3_HUB_ASSETS)).toHaveLength(24);
    expect(Object.keys(NB3_SUMMIT_ASSETS)).toHaveLength(34);
    expect(Object.keys(NB3_WEAPON_ICONS)).toHaveLength(56);
    expect(Object.keys(NB3_WEAPON_ICONS_HD)).toHaveLength(56);
    expect(Object.keys(NB3_PASSIVE_ICONS)).toHaveLength(66);
    expect(Object.keys(NB3_UNLOCK_ICONS)).toHaveLength(6);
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

  it('renders memoized papercraft primitives cleanly with preserved testIDs', () => {
    const tree = render(
      <View>
        <PaperTextureLayer tone="cream" blendMode="multiply" testID="pt-layer" />
        <CorrugatedStrip height={8} testID="corr-strip" />
        <Nb3Image source={NB3_ASSETS.homeTitleLogo} style={{ width: 120, height: 34 }} testID="nb3-img" />
        <NineSlicePlate
          source={NB3_HUB_ASSETS.cardCream}
          slice={NB3_HUB_SLICES.cardCream.slice}
          edgeWidth={NB3_HUB_SLICES.cardCream.edgeWidth}
          testID="nine-slice"
        />
        <WeaponArtIcon weaponId="glass-sword" size={28} testID="weapon-art" />
        <PassiveArtIcon passiveId="zoomies" size={20} testID="passive-art" />
        <CorrugatedPedestal variant="round" active testID="pedestal-round" />
        <PaperSurface tone="gold" tornBottom testID="paper-surface">
          <PaperTitle text="TRIOEVO" letterTilt testID="paper-title" />
        </PaperSurface>
        <StitchedButton label="Fight" onPress={() => {}} testID="stitched-btn" />
        <TornBanner tone="sky" tape text="Tip" testID="torn-banner" />
        <PaperRibbon label="New" testID="paper-ribbon" />
        <PaperSticker borderPx={1.6} testID="compact-sticker">
          <View style={{ width: 20, height: 20 }} />
        </PaperSticker>
      </View>
    );

    expect(tree.getByTestId('pt-layer', { includeHiddenElements: true })).toBeTruthy();
    expect(tree.getByTestId('corr-strip', { includeHiddenElements: true })).toBeTruthy();
    expect(tree.getByTestId('nb3-img')).toBeTruthy();
    expect(tree.getByTestId('nine-slice')).toBeTruthy();
    expect(tree.getByTestId('weapon-art')).toBeTruthy();
    expect(tree.getByTestId('passive-art')).toBeTruthy();
    expect(tree.getByTestId('pedestal-round')).toBeTruthy();
    expect(tree.getByTestId('paper-surface')).toBeTruthy();
    expect(tree.getByTestId('paper-title')).toBeTruthy();
    expect(tree.getByTestId('stitched-btn')).toBeTruthy();
    expect(tree.getByTestId('torn-banner')).toBeTruthy();
    expect(tree.getByTestId('paper-ribbon')).toBeTruthy();
    expect(tree.getByTestId('compact-sticker')).toBeTruthy();
    tree.unmount();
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

  it('defeats Tailwind img max-width clamping in Nb3Image on Web and renders TheaterCurtain as a single full-width frame', () => {
    const origOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      const fakeSource = { uri: '/assets/papercraft/theater-curtains.webp' };

      const oversized = render(
        <Nb3Image
          source={fakeSource}
          resizeMode="stretch"
          style={{ position: 'absolute', left: '-100%', width: '200%', height: '100%' }}
          testID="nb3-oversized"
        />
      );
      const oversizedNode = oversized.toJSON() as { props: { style: Record<string, unknown>; 'data-testid': string } };
      expect(oversizedNode.props['data-testid']).toBe('nb3-oversized');
      expect(oversizedNode.props.style.maxWidth).toBe('none');
      expect(oversizedNode.props.style.width).toBe('200%');
      oversized.unmount();

      const explicitMax = render(
        <Nb3Image
          source={fakeSource}
          style={{ width: 200, height: 100, maxWidth: 120 }}
          testID="nb3-explicit-max"
        />
      );
      const explicitMaxNode = explicitMax.toJSON() as { props: { style: Record<string, unknown> } };
      expect(explicitMaxNode.props.style.maxWidth).toBe(120);
      explicitMax.unmount();

      const absFill = render(
        <Nb3Image
          source={fakeSource}
          resizeMode="cover"
          style={StyleSheet.absoluteFill}
          testID="nb3-abs-fill"
        />
      );
      const absNode = absFill.toJSON() as { props: { style: Record<string, unknown> } };
      expect(absNode.props.style.width).toBe('100%');
      expect(absNode.props.style.height).toBe('100%');
      expect(absNode.props.style.maxWidth).toBe('none');
      absFill.unmount();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    }

    const curtainTree = render(
      <TheaterCurtain showPedestal={false} showSpotlight showStars animateReveal={false} testID="test-theater" />
    );
    expect(curtainTree.getAllByTestId('theater-curtain-image', { includeHiddenElements: true })).toHaveLength(1);
    expect(curtainTree.getByTestId('theater-bg-image', { includeHiddenElements: true })).toBeTruthy();
    curtainTree.unmount();
  });
});
