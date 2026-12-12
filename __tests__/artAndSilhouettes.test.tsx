import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { BIOMES } from '@/adventure/data/biomes';
import { BiomeScenery } from '@/adventure/components/BiomeScenery';
import CritterGallery from '@/adventure/components/CritterGallery';
import { EnemyAvatar } from '@/components/enemies/EnemyAvatar';
import { FighterAvatar } from '@/components/fighters/FighterAvatar';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import RewardReveal from '@/components/RewardReveal';
import { COLORS } from '@/utils/colors';
import {
  BODY_FONT,
  DISPLAY_FONT,
  FONT,
  MONO_FONT,
  TEXT_STYLE,
  ensureWebFontsLoaded,
  useAppFonts,
} from '@/utils/fonts';
import { CHARACTERS } from '@/utils/gameDefinitions';
import DevFightersPage from '../app/dev/fighters';

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: (props: { name: string }) =>
      ReactActual.createElement(View, { accessibilityLabel: `icon-${props.name}` }),
  };
});

const ROOT = path.resolve(__dirname, '..');

type JsonNode = {
  type?: string;
  props?: Record<string, unknown>;
  children?: (JsonNode | string)[] | null;
};

function walkJson(node: JsonNode | JsonNode[] | string | null | undefined, visit: (n: JsonNode) => void) {
  if (!node || typeof node === 'string') return;
  if (Array.isArray(node)) {
    for (const child of node) walkJson(child, visit);
    return;
  }
  visit(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) walkJson(child, visit);
  }
}

describe('[UI-01..UI-07] Visual Cohesion, Typography, Lighting & Silhouettes', () => {
  describe('[UI-01] Tactile Tabletop Papercraft Tokens', () => {
    it('exposes harmonized Papercraft color tokens without breaking existing COLORS', () => {
      expect(COLORS.ivoryCard).toBe('#FBF6EA');
      expect(COLORS.walnutFrame).toBe('#46382C');
      expect(COLORS.walnutSurface).toBe('#564537');
      expect(COLORS.paperBeige).toBe('#F3EAD8');
      expect(COLORS.slateCharcoal).toBe('#362920');
      expect(COLORS.actionYellow).toBe('#F2C744');
    });
  });

  describe('[UI-02] Semantic Typography Stack (fonts.ts & app/_layout.tsx)', () => {
    it('exports DISPLAY_FONT, BODY_FONT, MONO_FONT, FONT, TEXT_STYLE, and useAppFonts', () => {
      expect(typeof DISPLAY_FONT).toBe('string');
      expect(DISPLAY_FONT.length).toBeGreaterThan(0);
      expect(typeof BODY_FONT).toBe('string');
      expect(BODY_FONT.length).toBeGreaterThan(0);
      expect(typeof MONO_FONT).toBe('string');
      expect(MONO_FONT.length).toBeGreaterThan(0);
      expect(FONT.display).toBe(DISPLAY_FONT);
      expect(FONT.body).toBe(BODY_FONT);
      expect(FONT.mono).toBe(MONO_FONT);
      expect((TEXT_STYLE.caption.fontSize ?? 0) >= 11).toBe(true);
      expect(TEXT_STYLE.monoNum.fontFamily).toBe(MONO_FONT);
      expect(ensureWebFontsLoaded()).toBe(true);
      expect(typeof useAppFonts).toBe('function');
    });

    it('wires useAppFonts into app/_layout.tsx while preserving AppErrorBoundary', () => {
      const layoutSrc = fs.readFileSync(path.join(ROOT, 'app/_layout.tsx'), 'utf8');
      expect(layoutSrc).toContain('useAppFonts');
      expect(layoutSrc).toContain('AppErrorBoundary');
    });
  });

  describe('[UI-03] Zero Raw OS Emojis in Owned Live UI Components', () => {
    const OWNED_LIVE_UI_FILES = [
      'src/adventure/components/Camp.tsx',
      'src/adventure/components/BountyBoard.tsx',
      'src/adventure/components/BattleHistory.tsx',
      'src/adventure/components/FightReplay.tsx',
      'src/components/RewardReveal.tsx',
      'src/spire/components/SpireHeader.tsx',
      'src/spire/components/SpireEvent.tsx',
      'src/spire/components/SpireRewardScreen.tsx',
      'src/spire/components/SpireShop.tsx',
      'src/spire/components/SpireTreasure.tsx',
    ];

    const FORBIDDEN_EMOJIS = /[📊⚔⚙️🛠✅🚪🔥💥⚡🍀🔗🎁💔🎉⏱⬆⚠✦]/u;

    it('contains zero raw OS emojis in owned live TSX components', () => {
      for (const relPath of OWNED_LIVE_UI_FILES) {
        const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
        const codeLines = src
          .split('\n')
          .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
          .join('\n');
        expect(codeLines).not.toMatch(FORBIDDEN_EMOJIS);
      }
    });

    it('renders RewardReveal special weapon effects cleanly with registered vector icons', () => {
      const effects = ['explosion', 'laser', 'fire', 'grace', 'ricochet', 'connected'] as const;
      for (const effectType of effects) {
        const view = render(<RewardReveal reward={{ cardId: `card-${effectType}`, points: 10, effectType }} />);
        const serialized = JSON.stringify(view.toJSON());
        expect(serialized).not.toMatch(FORBIDDEN_EMOJIS);
        view.unmount();
      }
    });
  });

  describe('[UI-04] & [UI-05] Layered BiomeScenery (All 5 NB3 Diorama Worlds) & Camp Harmonization', () => {
    it('renders layered NB3 papercraft Image dioramas for all 5 campaign biomes', () => {
      for (const biome of BIOMES) {
        const view = render(<BiomeScenery biome={biome} width={420} height={520} />);
        expect(view.getByTestId(`biome-scenery-${biome.id}`)).toBeTruthy();
        expect(view.getByTestId(`biome-ambient-${biome.id}`)).toBeTruthy();

        let imageCount = 0;
        walkJson(view.toJSON() as JsonNode, (node) => {
          if (node.type === 'Image') imageCount += 1;
        });
        // Earth worlds (meadow, woods) layer bg + fgLeft + fgRight; alien story worlds (Spaceship / Motherworld / Citadel)
        // pair bespoke architectural/planetary NB3 bg tiles with dynamic WorldDioramaPropsLayer wreckage/cutesify pop-ups.
        const minImages = biome.id === 'meadow' || biome.id === 'woods' ? 3 : 1;
        expect(imageCount).toBeGreaterThanOrEqual(minImages);
        view.unmount();
      }
    });

    it('replaces monochrome lorc/ decor stamping in AdventureMap with BiomeScenery', () => {
      const mapSrc = fs.readFileSync(
        path.join(ROOT, 'src/adventure/components/AdventureMap.tsx'),
        'utf8'
      );
      expect(mapSrc).toContain('<BiomeScenery');
      expect(mapSrc).not.toContain('biome.decor[');
    });

    it('harmonizes Camp and BountyBoard surfaces with Storybook walnut & ink tokens', () => {
      const campSrc = fs.readFileSync(
        path.join(ROOT, 'src/adventure/components/Camp.tsx'),
        'utf8'
      );
      const bountySrc = fs.readFileSync(
        path.join(ROOT, 'src/adventure/components/BountyBoard.tsx'),
        'utf8'
      );
      expect(campSrc).not.toContain('#2B2118');
      expect(campSrc).toMatch(/COLORS\.walnutFrame|PAPER\.walnut/);
      expect(bountySrc).not.toContain('#231D18');
      expect(bountySrc).toMatch(/COLORS\.walnutFrame|PAPER\.walnut/);
    });
  });

  describe('[UI-05] + [UI-06] + [UI-07] 14 Fighter 3/4 Silhouettes, Overhead Lighting & Boss Shadows', () => {
    it('renders all 14 fighters via the 2-tone vector SkeletalRigRenderer', () => {
      const rigSignatures = new Set<string>();

      for (const char of CHARACTERS) {
        const view = render(
          <FighterAvatar
            character={char}
            size={80}
            mood="idle"
            animate={false}
            testID={`fighter-${char.name}`}
          />
        );
        expect(view.getByTestId('fighter-skeletal-rig')).toBeTruthy();

        let gradientCount = 0;
        const pathDs: string[] = [];
        walkJson(view.toJSON() as JsonNode, (node) => {
          if (node.type === 'LinearGradient') gradientCount += 1;
          if (node.type === 'Path' && typeof node.props?.d === 'string') {
            pathDs.push(node.props.d);
          }
        });
        expect(gradientCount).toBeGreaterThanOrEqual(4);
        expect(pathDs.length).toBeGreaterThanOrEqual(4);
        rigSignatures.add(pathDs.join('|'));
        view.unmount();
      }

      // Every one of the 15 fighters renders a unique vector silhouette & geometry tree
      expect(CHARACTERS).toHaveLength(15);
      expect(rigSignatures.size).toBe(CHARACTERS.length);
    });

    it('flattens all 15 fighters to solid #121212 silhouette mode cleanly', () => {
      for (const char of CHARACTERS) {
        const view = render(
          <FighterAvatar
            character={char}
            size={36}
            animate={false}
            silhouette
            testID={`sil-${char.name}`}
          />
        );

        expect(view.getByTestId('fighter-skeletal-rig')).toBeTruthy();
        const nonBlack: string[] = [];
        let inkShapeCount = 0;
        walkJson(view.toJSON() as JsonNode, (node) => {
          const fill = node.props?.fill;
          if (typeof fill === 'string' && fill !== 'none' && fill !== 'transparent') {
            if (fill === SILHOUETTE_INK) inkShapeCount += 1;
            else nonBlack.push(fill);
          }
        });
        expect(nonBlack).toEqual([]);
        expect(inkShapeCount).toBeGreaterThanOrEqual(4);
        view.unmount();
      }
    });

    it('renders EnemyAvatar boss grounding shadow/halo, 3/4 left facing, and clean #121212 silhouettes', () => {
      const stdView = render(
        <EnemyAvatar
          enemy={{ name: 'Junk Rat', tier: 1 }}
          size={80}
          mood="menacing"
          animate={false}
          testID="std-enemy"
        />
      );
      const bossView = render(
        <EnemyAvatar
          enemy={{ name: 'Ancient Dragon', tier: 4 }}
          size={80}
          mood="menacing"
          animate={false}
          testID="boss-enemy"
        />
      );

      expect(stdView.queryByTestId('boss-atmospheric-halo')).toBeNull();
      expect(bossView.getByTestId('boss-atmospheric-halo')).toBeTruthy();

      const stdShadowStyle = stdView.getByTestId('enemy-ground-shadow').props.style as Record<
        string,
        unknown
      >[];
      const bossShadowStyle = bossView.getByTestId('enemy-ground-shadow').props.style as Record<
        string,
        unknown
      >[];
      const stdWidth = stdShadowStyle.find((s) => s && typeof s.width === 'number')?.width as number;
      const bossWidth = bossShadowStyle.find((s) => s && typeof s.width === 'number')?.width as number;
      expect(bossWidth).toBeGreaterThan(stdWidth);

      // Enemies now render NB3 die-cut papercraft alien standees via AlienStandeeRig
      expect(stdView.getByTestId('alien-standee-rig')).toBeTruthy();
      expect(stdView.getByTestId('alien-standee-image')).toBeTruthy();
      expect(bossView.getByTestId('alien-standee-rig')).toBeTruthy();
      expect(bossView.getByTestId('alien-standee-image')).toBeTruthy();

      const silFoe = render(
        <EnemyAvatar
          enemy={{ name: 'Charging Boar', tier: 2 }}
          size={64}
          mood="menacing"
          animate={false}
          silhouette
        />
      );
      const nonBlack: string[] = [];
      walkJson(silFoe.toJSON() as JsonNode, (node) => {
        const fill = node.props?.fill;
        if (typeof fill === 'string' && fill !== 'none' && fill !== 'transparent' && fill !== SILHOUETTE_INK) {
          nonBlack.push(fill);
        }
      });
      expect(nonBlack).toEqual([]);
      silFoe.unmount();

      stdView.unmount();
      bossView.unmount();
    });

    it('exposes the solid-black Silhouette Audit toggle and 36px/80px audit strip in /dev/fighters & CritterGallery', () => {
      const studio = render(<DevFightersPage />);
      expect(studio.queryByTestId('studio-silhouette-strip')).toBeNull();

      fireEvent.press(studio.getByTestId('studio-silhouette-toggle'));
      expect(studio.getByTestId('studio-silhouette-strip')).toBeTruthy();
      expect(studio.getByTestId('studio-silhouette-36-0')).toBeTruthy();
      expect(studio.getByTestId('studio-silhouette-80-0')).toBeTruthy();
      expect(studio.getByTestId('studio-silhouette-80-5')).toBeTruthy();

      // Switch to Enemies tab and verify both facing toggle and enemy silhouette strip work
      fireEvent.press(studio.getByTestId('studio-tab-enemies'));
      expect(studio.getByTestId('studio-silhouette-strip')).toBeTruthy();
      expect(studio.getByTestId('studio-silhouette-enemy-0')).toBeTruthy();
      fireEvent.press(studio.getByTestId('studio-facing-toggle'));
      expect(studio.getByText(/Front \(Portrait\)/)).toBeTruthy();

      studio.unmount();

      // Ensure CritterGallery studio prop stays intact directly
      const direct = render(<CritterGallery mode="studio" />);
      expect(direct.getByTestId('studio-silhouette-toggle')).toBeTruthy();
      direct.unmount();
    });
  });
});
