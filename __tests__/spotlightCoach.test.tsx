import fs from 'node:fs';
import path from 'node:path';
import React,{ useEffect } from 'react';
import { View } from 'react-native';
import { act,render,waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SPOTLIGHT_CATALOG,SpotlightAppProvider,SpotlightStorage,buildSpotlightSvgPath,computeScrimBands,resolveDialogueDock,resolveHandPlacement,useSpotlight,useSpotlightTarget,type SpotlightContextValue } from '@/spotlight';
import { storage } from '@/utils/storage';
import type { Anchors } from '@/fx/anchors';
import type { Card,CharacterName } from '@/types';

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
const stripSpecials = (c: Card): Card => ({
  ...c, bonusMoney: undefined, bonusPoints: undefined, holo: undefined, isWild: undefined, bounty: undefined,
  marked: undefined, health: undefined,
});
const makeMockAnchors = (slotY = 320): Anchors => ({
  ref: () => () => undefined, rootRef: () => undefined,
  rect: (name: string) => ({ x: 10, y: name.startsWith('slot:') ? slotY : 120, w: 80, h: 100 }),
  measure: jest.fn(), bump: jest.fn(), onBump: () => () => undefined,
});
const SAMPLE_IGNITION = {
  id: 1, foeName: 'Dozy Bunny', lethal: false, isBossOrElite: false,
  math: { cards: 6, collateral: {}, flatBonus: 0, multiplier: 1, rainbow: false, extra: 0, hit: 6, diffTraits: 1, sinceLastMs: 1000, combo: 0 },
};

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

const COMBAT_TARGET_RECTS: Record<'foe' | 'belt' | 'score' | 'idle', { id: string; rect: Rect }> = {
  foe: { id: 'combat:foe-bar', rect: { x: 20, y: 40, width: 320, height: 32 } },
  belt: { id: 'lab:card-marked', rect: { x: 10, y: 160, width: 320, height: 48 } },
  score: { id: 'combat:score-bar', rect: { x: 10, y: 120, width: 320, height: 28 } },
  idle: { id: 'lab:card-pinata', rect: { x: 24, y: 84, width: 220, height: 6 } },
};

describe('Spotlight Coach System', () => {
  beforeEach(() => { SpotlightStorage.resetAll(); });

  describe('Catalog integrity & coverage', () => {
    it('defines unique tour IDs, unique step IDs, valid icons, and proper corner placement', () => {
      const ids = new Set<string>();
      for (const tour of SPOTLIGHT_CATALOG) {
        expect(ids.has(tour.id)).toBe(false);
        ids.add(tour.id);
        expect(tour.steps.length).toBeGreaterThan(0);
        expect(tour.speakerPosition).toBe(tour.category === 'combat' ? 'combat-top-left' : 'menu-bottom-right');
        const stepIds = new Set<string>();
        for (const step of tour.steps) {
          expect(stepIds.has(step.stepId)).toBe(false);
          stepIds.add(step.stepId);
          expect(step.title.trim().length > 0 && step.body.trim().length > 0).toBe(true);
          if (step.ctaLabel) expect(step.ctaLabel.length).toBeLessThanOrEqual(16);
          if (step.badge) expect(step.badge.length).toBeLessThanOrEqual(tour.steps.length > 1 ? 13 : 15);
          if (step.icon) expect(VALID_ICONS.has(step.icon)).toBe(true);
          const copy = `${step.badge ?? ''} ${step.title} ${step.body}`;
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
      // The first Shop says what it is, then it is learned by doing: buying and rolling are real taps, followed by Auto Buy and Fight.
      expect(getTour('lab_shop_intro').steps.map(s => [s.targetId, s.interaction])).toEqual([
        ['lab:shop-coins', 'pause'], ['lab:shop-offers', 'tap-target'], ['lab:shop-bought', 'pause'], ['lab:shop-roll', 'tap-target'], ['lab:shop-auto-buy', 'pause'], ['lab:shop-fight', 'pause'],
      ]);
      for (const tour of SPOTLIGHT_CATALOG) if (tour.category !== 'combat' && tour.id !== 'lab_shop_intro') expect(tour.steps.every(s => s.interaction === 'pause')).toBe(true);
    });
  });

  describe('Pure geometry (cutout path, 4-band interactive scrim, corner dodge & hand)', () => {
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

    it('keeps combat speaker TOP-LEFT by default and dodges to bottom-left only when target is in the top band', () => {
      expect(resolveDialogueDock('combat-top-left', { x: 100, y: 380, width: 90, height: 110 }, screen, insets)).toMatchObject({ avatarSide: 'left', vertical: 'top', dodged: false });
      expect(resolveDialogueDock('combat-top-left', { x: 20, y: 44, width: 335, height: 32 }, screen, insets)).toMatchObject({ avatarSide: 'left', vertical: 'bottom', dodged: true });
    });

    it('keeps menu speaker BOTTOM-RIGHT by default and dodges to top-right when target is near the bottom', () => {
      expect(resolveDialogueDock('menu-bottom-right', { x: 20, y: 90, width: 335, height: 80 }, screen, insets)).toMatchObject({ avatarSide: 'right', vertical: 'bottom', dodged: false });
      expect(resolveDialogueDock('menu-bottom-right', { x: 20, y: 580, width: 335, height: 54 }, screen, insets)).toMatchObject({ avatarSide: 'right', vertical: 'top', dodged: true });
    });

    it('places the pointing hand cleanly inside screen bounds', () => {
      const hole = { x: 120, y: 560, width: 140, height: 48 };
      const hand = resolveHandPlacement(hole, screen, resolveDialogueDock('menu-bottom-right', hole, screen, insets));
      expect(hand.x >= 8 && hand.x <= screen.width - 44 && hand.y >= 8 && hand.y <= screen.height - 44).toBe(true);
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
