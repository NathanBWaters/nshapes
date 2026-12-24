import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { fireEvent,render } from '@testing-library/react-native';
import CritterGallery from '@/dev/CritterStudio';
import { EnemyAvatar } from '@/components/enemies/EnemyAvatar';
import { FighterAvatar } from '@/components/fighters/FighterAvatar';
import { Nb3Image } from '@/components/papercraft/Nb3Image';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import { COLORS } from '@/utils/colors';
import { CHARACTERS } from '@/utils/gameDefinitions';
import DevFightersPage from '../app/dev/fighters';

/** `memo` wraps the component; the test renderer finds the one inside. */
const PaintedImage = (Nb3Image as unknown as { type: typeof Nb3Image }).type;

jest.mock('@/components/Icon', () => {
  const R = require('react');
  const { View } = require('react-native');
  return { __esModule: true, default: (p: { name: string }) => R.createElement(View, { accessibilityLabel: `icon-${p.name}` }) };
});

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
type JsonNode = { type?: string; props?: Record<string, unknown>; children?: (JsonNode | string)[] | null };
function walkJson(node: JsonNode | JsonNode[] | string | null | undefined, visit: (n: JsonNode) => void) {
  if (!node || typeof node === 'string') return;
  if (Array.isArray(node)) { node.forEach(c => walkJson(c, visit)); return; }
  visit(node);
  if (Array.isArray(node.children)) node.children.forEach(c => walkJson(c, visit));
}

describe('[UI-01..UI-07] Visual Cohesion, Typography, Lighting & Silhouettes', () => {
  describe('[UI-01] Tactile Tabletop Papercraft Tokens', () => {
    it('exposes harmonized Papercraft color tokens without breaking existing COLORS', () => {
      expect(COLORS).toMatchObject({
        ivoryCard: '#FBF6EA', walnutFrame: '#46382C', walnutSurface: '#564537',
        paperBeige: '#F3EAD8', slateCharcoal: '#362920', actionYellow: '#F2C744',
      });
    });
  });

  describe('[UI-02] Semantic Typography Stack (fonts.ts & app/_layout.tsx)', () => {

    it('wires useAppFonts into app/_layout.tsx while preserving AppErrorBoundary', () => {
      const layoutSrc = readSrc('app/_layout.tsx');
      expect(layoutSrc).toContain('useAppFonts');
      expect(layoutSrc).toContain('AppErrorBoundary');
    });
  });

  describe('[UI-05] + [UI-06] + [UI-07] 14 Fighter 3/4 Silhouettes, Overhead Lighting & Boss Shadows', () => {
    it('renders all 15 fighters as painted paper puppets, each with their own art and face', () => {
      const rigSignatures = new Set<string>();
      for (const char of CHARACTERS) {
        const view = render(<FighterAvatar character={char} size={80} mood="idle" animate={false} testID={`fighter-${char.name}`} />);
        expect(view.getByTestId('fighter-skeletal-rig')).toBeTruthy();
        const painted = view.UNSAFE_getAllByType(PaintedImage).map(n => String(JSON.stringify(n.props.source)));
        const pathDs: string[] = [];
        walkJson(view.toJSON() as JsonNode, n => {
          if (n.type === 'Path' && typeof n.props?.d === 'string') pathDs.push(n.props.d);
        });
        expect(painted.length).toBeGreaterThanOrEqual(6);
        expect(pathDs.length).toBeGreaterThanOrEqual(4);
        rigSignatures.add(pathDs.join('|'));
        view.unmount();
      }
      expect(CHARACTERS).toHaveLength(15);
      expect(rigSignatures.size).toBe(CHARACTERS.length);
    });

    it('flattens all 15 fighters to solid #121212 silhouette mode cleanly', () => {
      for (const char of CHARACTERS) {
        const view = render(<FighterAvatar character={char} size={36} animate={false} silhouette testID={`sil-${char.name}`} />);
        expect(view.getByTestId('fighter-skeletal-rig')).toBeTruthy();
        const nonBlack: string[] = [];
        let inkShapeCount = 0;
        walkJson(view.toJSON() as JsonNode, n => {
          const fill = n.props?.fill;
          if (typeof fill === 'string' && fill !== 'none' && fill !== 'transparent') {
            if (fill === SILHOUETTE_INK) inkShapeCount += 1;
            else nonBlack.push(fill);
          }
        });
        expect(nonBlack).toEqual([]);
        expect(inkShapeCount).toBe(0);
        const painted = view.UNSAFE_getAllByType(PaintedImage);
        expect([painted.length >= 6, painted.every(n => n.props.silhouette === true)]).toEqual([true, true]);
        view.unmount();
      }
    });

    it('renders EnemyAvatar boss grounding shadow/halo, 3/4 left facing, and clean #121212 silhouettes', () => {
      const stdView = render(<EnemyAvatar enemy={{ name: 'Junk Rat', tier: 1 }} size={80} mood="menacing" animate={false} testID="std-enemy" />);
      const bossView = render(<EnemyAvatar enemy={{ name: 'Ancient Dragon', tier: 4 }} size={80} mood="menacing" animate={false} testID="boss-enemy" />);
      expect(stdView.queryByTestId('boss-atmospheric-halo')).toBeNull();
      expect(bossView.getByTestId('boss-atmospheric-halo')).toBeTruthy();

      const shadowW = (v: ReturnType<typeof render>) =>
        (v.getByTestId('enemy-ground-shadow').props.style as Record<string, unknown>[]).find(s => s && typeof s.width === 'number')?.width as number;
      expect(shadowW(bossView)).toBeGreaterThan(shadowW(stdView));
      for (const v of [stdView, bossView]) {
        expect(v.getByTestId('alien-standee-rig')).toBeTruthy();
        expect(v.getByTestId('alien-standee-image')).toBeTruthy();
      }

      const silFoe = render(<EnemyAvatar enemy={{ name: 'Charging Boar', tier: 2 }} size={64} mood="menacing" animate={false} silhouette />);
      const nonBlack: string[] = [];
      walkJson(silFoe.toJSON() as JsonNode, n => {
        const fill = n.props?.fill;
        if (typeof fill === 'string' && fill !== 'none' && fill !== 'transparent' && fill !== SILHOUETTE_INK) nonBlack.push(fill);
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
      for (const id of ['studio-silhouette-strip', 'studio-silhouette-36-0', 'studio-silhouette-80-0', 'studio-silhouette-80-5']) {
        expect(studio.getByTestId(id)).toBeTruthy();
      }
      fireEvent.press(studio.getByTestId('studio-tab-enemies'));
      expect(studio.getByTestId('studio-silhouette-strip')).toBeTruthy();
      expect(studio.getByTestId('studio-silhouette-enemy-0')).toBeTruthy();
      fireEvent.press(studio.getByTestId('studio-facing-toggle'));
      expect(studio.getByText(/Front \(Portrait\)/)).toBeTruthy();
      studio.unmount();

      const direct = render(<CritterGallery />);
      expect(direct.getByTestId('studio-silhouette-toggle')).toBeTruthy();
      direct.unmount();
    });
  });
});
