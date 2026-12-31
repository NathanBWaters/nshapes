import fs from 'node:fs';
import path from 'node:path';
import React,{ useEffect } from 'react';
import { View } from 'react-native';
import { act,render,waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SPOTLIGHT_CATALOG,SpotlightAppProvider,SpotlightStorage,buildSpotlightSvgPath,computeScrimBands,placeGuideCard,resolveHandPlacement,useSpotlight,useSpotlightTarget,type SpotlightContextValue } from '@/spotlight';
import { storage } from '@/utils/storage';
import type { CharacterName } from '@/types';

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());
jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  band: { setMood: jest.fn(), playScreenMusic: jest.fn(), stop: jest.fn(), audition: jest.fn() },
  music: { setMood: jest.fn(), playScreenMusic: jest.fn(), stop: jest.fn() },
}));
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());

const ICON_SRC = fs.readFileSync(path.join(process.cwd(), 'src/components/Icon.tsx'), 'utf8');
const VALID_ICONS = new Set([...ICON_SRC.slice(ICON_SRC.indexOf('const ICON_REGISTRY')).matchAll(/^\s*'([^']+)':/gm)].map(m => m[1]));
const SAFE_METRICS = { frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 20, right: 0, bottom: 16, left: 0 } };
const wrapCoach = (node: React.ReactElement, initialSpeaker?: CharacterName) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}><SpotlightAppProvider initialSpeaker={initialSpeaker}>{node}</SpotlightAppProvider></SafeAreaProvider>
);
const getTour = (id: string) => SPOTLIGHT_CATALOG.find(t => t.id === id)!;
type Rect = { x: number; y: number; width: number; height: number };
const StaticTarget: React.FC<{ id: string; rect: Rect | null; enabled?: boolean }> = ({ id, rect, enabled = true }) => {
  const ref = useSpotlightTarget(id, { enabled, measure: async () => rect });
  return <View ref={ref} />;
};
const TargetHarness: React.FC<{ onApi: (c: SpotlightContextValue) => void; targets: { id: string; rect: Rect | null; enabled?: boolean }[]; children?: React.ReactNode }> = ({
  onApi, targets, children,
}) => {
  const ctx = useSpotlight();
  useEffect(() => { onApi(ctx); }, [ctx, onApi]);
  return <View>{targets.map((t, i) => <StaticTarget key={`${t.id}-${i}`} {...t} />)}{children}</View>;
};

describe('Spotlight Coach System', () => {
  beforeEach(() => { SpotlightStorage.resetAll(); });

  describe('Catalog integrity & coverage', () => {
    it('defines unique tour IDs, unique step IDs, valid icons, and few words', () => {
      const ids = new Set<string>();
      for (const tour of SPOTLIGHT_CATALOG) {
        expect(ids.has(tour.id)).toBe(false);
        ids.add(tour.id);
        expect(tour.steps.length).toBeGreaterThan(0);
        const stepIds = new Set<string>();
        for (const step of tour.steps) {
          expect(stepIds.has(step.stepId)).toBe(false);
          stepIds.add(step.stepId);
          expect(step.title.trim().length > 0 && step.body.trim().length > 0).toBe(true);
          if (step.ctaLabel) expect(step.ctaLabel.length).toBeLessThanOrEqual(16);
          // A title and one short line: it is read at a glance or not at all.
          expect([step.stepId, step.title.split(' ').length <= 7, step.body.split(' ').length <= 10]).toEqual([step.stepId, true, true]);
          if (step.icon) expect(VALID_ICONS.has(step.icon)).toBe(true);
          const copy = `${step.title} ${step.body}`;
          const copyWithoutWeaponNames = copy.replace(/\bRainbow Charm\b/g, '');
          expect(copyWithoutWeaponNames).not.toMatch(/\b(Trio|Stun|Stunned|Charm|click|woodland|lightning|Pink)\b/i);
          expect(copy).not.toMatch(/\bSets?\b/);
          expect(copy).not.toContain('×2.5');
          expect(copy).not.toContain('green Synergy');
        }
      }
    });

    it('covers the shop, Auto Buy, evolutions, bonus cards, hidden chests and retries, and pauses the game in menus', () => {
      expect(SPOTLIGHT_CATALOG.map(t => t.id).sort()).toEqual([
        'lab_evo_intro', 'lab_floor_retry', 'lab_hidden_chest', 'lab_marked_card', 'lab_pinata_auto', 'lab_shop_auto_buy', 'lab_shop_intro', 'lab_shop_lock',
      ]);
      // The first Shop is learned by doing: buy one, see that it works by itself, go on.
      expect(getTour('lab_shop_intro').steps.map(s => [s.targetId, s.interaction])).toEqual([
        ['lab:shop-offers', 'tap-target'], ['lab:shop-bought', 'pause'], ['lab:shop-fight', 'pause'],
      ]);
      for (const tour of SPOTLIGHT_CATALOG) if (tour.category !== 'combat' && tour.id !== 'lab_shop_intro') expect(tour.steps.every(s => s.interaction === 'pause')).toBe(true);
    });
  });

  describe('Pure geometry (cutout path, 4-band interactive scrim, card & hand)', () => {
    const screen = { width: 375, height: 667 };
    const insets = { top: 20, right: 0, bottom: 16, left: 0 };

    it('builds a valid evenodd SVG cutout path with inner rounded rect', () => {
      const svgPath = buildSpotlightSvgPath(screen, { x: 40, y: 200, width: 295, height: 44, radius: 12 });
      expect(svgPath).toContain('M0 0 H375 V667 H0 Z');
      expect(svgPath).toContain('A12 12');
    });

    it('computes 4 non-overlapping scrim bands leaving the target hole open for real clicks', () => {
      expect(computeScrimBands({ x: 50, y: 200, width: 120, height: 60 }, screen)).toEqual({
        top: { x: 0, y: 0, width: 375, height: 200 }, bottom: { x: 0, y: 260, width: 375, height: 407 },
        left: { x: 0, y: 200, width: 50, height: 60 }, right: { x: 170, y: 200, width: 205, height: 60 },
      });
    });

    it('puts the card beside the lit thing, never over it and never off the screen', () => {
      for (const at of [{ x: 20, y: 44, width: 335, height: 32 }, { x: 100, y: 380, width: 90, height: 110 }, { x: 20, y: 580, width: 335, height: 54 }, { x: 10, y: 130, width: 355, height: 90 }]) {
        const card = placeGuideCard(at, screen, insets, 170);
        expect([card.left >= 0, card.left + card.width <= screen.width, card.top >= insets.top, card.top + 170 <= screen.height - insets.bottom]).toEqual([true, true, true, true]);
        expect(card.top + 170 <= at.y || card.top >= at.y + at.height).toBe(true);
        expect(card.side).toBe(card.top < at.y ? 'above' : 'below');
      }
    });

    it('places the pointing hand cleanly inside screen bounds', () => {
      const hole = { x: 120, y: 560, width: 140, height: 48 };
      for (const side of ['above', 'below'] as const) {
        const hand = resolveHandPlacement(hole, screen, side);
        expect(hand.x >= 8 && hand.x <= screen.width - 44 && hand.y >= 8 && hand.y <= screen.height - 44).toBe(true);
      }
    });
  });

  describe('End-to-end provider, interactive tap-target, smart gating & exit-all', () => {

    it('never marks a tour seen when target measurement fails, scopes dismissTransient(tourId), stacks targets, and shields forced tours', async () => {
      let api!: SpotlightContextValue;
      const renderStack = (mountSecondCamp: boolean) => wrapCoach(
        <TargetHarness onApi={c => { api = c; }} targets={[
          { id: 'lab:card-pinata', rect: null },
          { id: 'lab:card-marked', rect: { x: 16, y: 260, width: 343, height: 26 } },
          { id: 'lab:card-hidden-chest', rect: { x: 240, y: 580, width: 110, height: 52 } },
          { id: 'lab:card-hidden-chest', rect: { x: 120, y: 500, width: 110, height: 52 }, enabled: mountSecondCamp },
        ]} />
      );
      const utils = render(renderStack(true));
      expect(api.hasTarget('lab:card-hidden-chest')).toBe(true);
      utils.rerender(renderStack(false));
      expect(api.hasTarget('lab:card-hidden-chest')).toBe(true);

      act(() => { expect(api.triggerTour('lab_pinata_auto')).toBe(true); });
      await waitFor(() => { expect(api.isActive).toBe(false); }, { timeout: 2500 });
      expect(SpotlightStorage.hasSeen('lab_pinata_auto')).toBe(false);

      act(() => { expect(api.triggerTour('lab_hidden_chest', { force: true })).toBe(true); });
      await waitFor(() => { expect(api.session?.tour.id).toBe('lab_hidden_chest'); });
      act(() => { expect(api.triggerTour('lab_marked_card')).toBe(false); });
      expect(api.session?.tour.id).toBe('lab_hidden_chest');

      act(() => { api.dismissTransient('lab_marked_card'); });
      expect(api.isActive).toBe(true);
      act(() => { api.dismissTransient('lab_hidden_chest'); });
      expect([api.isActive, SpotlightStorage.hasSeen('lab_hidden_chest')]).toEqual([false, false]);
    });

    it('circuit-breaks unmeasurable targets, prevents repeat after dismissTransient/preemption/same-tick trigger, and guards silent storage drop', async () => {
      let api!: SpotlightContextValue;
      const view = render(wrapCoach(
        <TargetHarness onApi={c => { api = c; }} targets={[
          { id: 'lab:card-pinata', rect: null },
          { id: 'lab:card-marked', rect: { x: 16, y: 180, width: 280, height: 44 } },
          { id: 'lab:card-hidden-chest', rect: { x: 16, y: 260, width: 343, height: 26 } },
        ]} />
      ));

      act(() => { expect(api.triggerTour('lab_pinata_auto')).toBe(true); });
      await waitFor(() => { expect(api.isActive).toBe(false); }, { timeout: 2500 });
      expect(SpotlightStorage.hasSeen('lab_pinata_auto')).toBe(false);
      act(() => { expect(api.triggerTour('lab_pinata_auto')).toBe(false); });

      act(() => { expect(api.triggerTour('lab_pinata_auto', { force: true })).toBe(true); });
      await waitFor(() => { expect(api.isActive).toBe(true); });
      act(() => { api.dismissTransient('lab_pinata_auto'); });

      act(() => { expect([api.triggerTour('lab_marked_card'), api.triggerTour('lab_marked_card')]).toEqual([true, false]); });
      await waitFor(() => { expect([api.session?.tour.id, api.session?.measuring]).toEqual(['lab_marked_card', false]); });

      act(() => { expect(api.triggerTour('lab_hidden_chest')).toBe(true); });
      await waitFor(() => { expect([api.session?.tour.id, api.session?.measuring]).toEqual(['lab_hidden_chest', false]); });
      expect([SpotlightStorage.hasSeen('lab_marked_card'), SpotlightStorage.hasSeen('lab_hidden_chest')]).toEqual([true, true]);

      act(() => { api.dismissTransient(); });
      expect(api.isActive).toBe(false);
      act(() => { expect([api.triggerTour('lab_marked_card'), api.triggerTour('lab_hidden_chest')]).toEqual([false, false]); });

      const [origSet, origGet] = [storage.set, storage.getString];
      try {
        storage.set = jest.fn();
        storage.getString = jest.fn(() => undefined);
        SpotlightStorage.markSeen('lab_floor_retry');
        expect(SpotlightStorage.hasSeen('lab_floor_retry')).toBe(true);
      } finally { storage.set = origSet; storage.getString = origGet; SpotlightStorage.resetAll(); }
      view.unmount();
    });
  });
});
