import fs from 'node:fs';
import path from 'node:path';
import React, { useEffect } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  SPOTLIGHT_CATALOG,
  SpotlightAppProvider,
  SpotlightHelpButton,
  SpotlightStorage,
  SpotlightTarget,
  buildSpotlightSvgPath,
  computeScrimBands,
  resolveDialogueDock,
  resolveHandPlacement,
  useSpotlight,
  useSpotlightTarget,
  type SpotlightContextValue,
} from '@/spotlight';
import { isCardMarked } from '@/adventure/engine/cardPredicates';
import {
  isHazardCard,
  isSnareCard,
  isSpecialBonusCard,
  pickRelevantCombatTour,
  unionTargetRects,
} from '@/spotlight/useCombatSpotlights';
import type { Card } from '@/types';

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return ReactActual.createElement(RNText, { testID: `icon-${name}` }, name);
  };
});

jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  band: { setMood: jest.fn(), playScreenMusic: jest.fn(), stop: jest.fn(), audition: jest.fn() },
  music: { setMood: jest.fn(), playScreenMusic: jest.fn(), stop: jest.fn() },
}));

jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(RNView, { testID, accessibilityLabel: `fighter-avatar-${character}` }),
  };
});

const ICON_SRC = fs.readFileSync(path.join(process.cwd(), 'src/components/Icon.tsx'), 'utf8');
const VALID_ICONS = new Set(
  [...ICON_SRC.slice(ICON_SRC.indexOf('const ICON_REGISTRY')).matchAll(/^\s*'([^']+)':/gm)].map(m => m[1])
);

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 20, right: 0, bottom: 16, left: 0 },
};

describe('Spotlight Coach System', () => {
  beforeEach(() => {
    SpotlightStorage.resetAll();
  });

  describe('Catalog integrity & coverage', () => {
    it('defines unique tour IDs, unique step IDs, valid icons, and proper corner placement', () => {
      const ids = new Set<string>();
      for (const tour of SPOTLIGHT_CATALOG) {
        expect(ids.has(tour.id)).toBe(false);
        ids.add(tour.id);
        expect(tour.steps.length).toBeGreaterThan(0);

        if (tour.category === 'combat') {
          expect(tour.speakerPosition).toBe('combat-top-left');
        } else {
          expect(tour.speakerPosition).toBe('menu-bottom-right');
        }

        const stepIds = new Set<string>();
        for (const step of tour.steps) {
          expect(stepIds.has(step.stepId)).toBe(false);
          stepIds.add(step.stepId);
          expect(step.title.trim().length).toBeGreaterThan(0);
          expect(step.body.trim().length).toBeGreaterThan(0);
          if (step.ctaLabel) {
            expect(step.ctaLabel.length).toBeLessThanOrEqual(16);
          }
          if (step.icon) {
            expect(VALID_ICONS.has(step.icon)).toBe(true);
          }
          // Canonical terminology & accuracy guardrails across all 38 tours
          const copy = `${step.badge ?? ''} ${step.title} ${step.body}`;
          expect(copy).not.toMatch(/\b(Trio|Stun|Stunned|Charm|click|woodland|lightning)\b/i);
          expect(copy).not.toContain('×2.5');
          expect(copy).not.toContain('green Synergy');
        }
      }
    });

    it('covers all 36 Adventure, Roguelike, Combat, Skills, Evolutions, Upgrades, Counter Bar, and Marked Cards topics', () => {
      expect(SPOTLIGHT_CATALOG).toHaveLength(36);
      const ids = new Set(SPOTLIGHT_CATALOG.map(t => t.id));
      expect(ids.has('combat_midfight_shop')).toBe(false);
      expect(ids.has('combat_midfight_levelup')).toBe(false);
      for (const required of [
        'combat_first_battle',
        'combat_hearts_and_goals',
        'combat_counter_bar',
        'combat_counter_specific',
        'combat_marked_cards',
        'combat_special_cards',
        'combat_snare_card',
        'combat_weapon_belt',
        'combat_score_equation',
        'combat_evolution_charging',
        'combat_evolution_ignited',
        'combat_shading_surge',
        'combat_hazards_board',
        'combat_inactivity_bar',
        'combat_hints',
        'combat_graces',
        'combat_sacrifice_redraw',
        'combat_passives_hud',
        'adv_map_intro',
        'adv_camp_nudge',
        'adv_level_preview',
        'adv_cauldron_wager',
        'adv_camp_hub',
        'adv_bounty_board',
        'adv_skill_tree_walkthrough',
        'adv_armory_and_evolutions',
        'adv_workshop_upgrades',
        'spire_setup_intro',
        'spire_map_intro',
        'spire_encounter_preview',
        'spire_reward_draft',
        'spire_shop_intro',
        'spire_campfire_intro',
        'spire_mystery_event',
        'spire_treasure_vault',
        'spire_build_evolutions',
      ]) {
        expect(ids.has(required)).toBe(true);
      }
    });

    it('keeps spire_reward_draft non-trapping, spire:first-node rounded, and bounty-tabs non-floating', () => {
      const rewardTour = SPOTLIGHT_CATALOG.find(t => t.id === 'spire_reward_draft')!;
      expect(rewardTour.steps.every(s => s.interaction !== 'tap-target')).toBe(true);
      expect(rewardTour.steps.some(s => s.targetId === 'spire:reward-first-pick')).toBe(false);
      expect(rewardTour.steps[0].body).toContain('color-coded Synergy');
      expect(rewardTour.steps[0].body).toContain('20¢');

      const spireMapTour = SPOTLIGHT_CATALOG.find(t => t.id === 'spire_map_intro')!;
      const firstNodeStep = spireMapTour.steps.find(s => s.stepId === 'first-node')!;
      expect(firstNodeStep.cutout?.shape).toBe('rounded');

      const bountyTour = SPOTLIGHT_CATALOG.find(t => t.id === 'adv_bounty_board')!;
      const bountyTabsStep = bountyTour.steps.find(s => s.stepId === 'bounty-tabs')!;
      expect(bountyTabsStep.allowFloatingFallback).toBeFalsy();

      const cauldronTour = SPOTLIGHT_CATALOG.find(t => t.id === 'adv_cauldron_wager')!;
      expect(cauldronTour.steps[0].body).toContain('2×');

      const hintsTour = SPOTLIGHT_CATALOG.find(t => t.id === 'combat_hints')!;
      expect(hintsTour.steps[0].body).toContain('full 3-card Set');

      const hazardsTour = SPOTLIGHT_CATALOG.find(t => t.id === 'combat_hazards_board')!;
      expect(hazardsTour.steps[0].body).toContain('Duds');
    });

    it('classifies Piñata, Snare, friendly weapons (Flint Spark, Fog Lantern, Thorn Bush), enemy hazards, and WILD special cards accurately', () => {
      const baseCard: Card = {
        id: 'c1',
        shape: 'oval',
        color: 'red',
        number: 1,
        shading: 'solid',
        selected: false,
      };
      // Friendly Piñata (has health: 2 AND bounty: 3) must trigger Marked, NEVER Hazard!
      const pinata: Card = { ...baseCard, health: 2, bounty: 3 };
      expect(isCardMarked(pinata)).toBe(true);
      expect(isHazardCard(pinata)).toBe(false);

      // Snare trap has its own dedicated warning (never match directly!) and is NOT lumped into hazards
      const snare: Card = { ...baseCard, snare: 'right' };
      expect(isSnareCard(snare)).toBe(true);
      expect(isHazardCard(snare)).toBe(false);

      // Friendly weapons (Flint Spark fire, Fog Lantern face-down, Thorn Bush thorns) are NOT enemy hazards
      expect(isHazardCard({ ...baseCard, onFire: true })).toBe(false);
      expect(isHazardCard({ ...baseCard, isFaceDown: true, fogFlipAt: 8_000 })).toBe(false);
      expect(isHazardCard({ ...baseCard, thornAt: 12_000 })).toBe(false);

      // Enemy hazards (Bomb, Countdown, Dud, Enemy Face-Down, Enemy Armor) ARE classified as hazards
      expect(isHazardCard({ ...baseCard, hasBomb: true })).toBe(true);
      expect(isHazardCard({ ...baseCard, hasCountdown: true })).toBe(true);
      expect(isHazardCard({ ...baseCard, isDud: true })).toBe(true);
      expect(isHazardCard({ ...baseCard, isFaceDown: true })).toBe(true);
      expect(isHazardCard({ ...baseCard, health: 3 })).toBe(true);

      // Special bonus cards (Holo, WILD, +5 Power, +3¢ Gold) exclude marked/snare/hazard
      expect(isSpecialBonusCard({ ...baseCard, holo: true })).toBe(true);
      expect(isSpecialBonusCard({ ...baseCard, isWild: true })).toBe(true);
      expect(isSpecialBonusCard({ ...baseCard, bonusPoints: 5 })).toBe(true);
      expect(isSpecialBonusCard({ ...baseCard, bonusMoney: 3 })).toBe(true);
      expect(isSpecialBonusCard({ ...pinata, holo: true })).toBe(false);
    });

    it('unions multiple passive rects cleanly and picks relevant combat guide without getting stuck on calm Parry', () => {
      expect(
        unionTargetRects([
          { x: 20, y: 100, width: 64, height: 24 },
          null,
          { x: 92, y: 100, width: 70, height: 24 },
        ])
      ).toEqual({ x: 20, y: 100, width: 142, height: 24 });
      expect(unionTargetRects([null, undefined])).toBeNull();

      // Active windup triggers generic or specific Counter-Parry tour
      expect(
        pickRelevantCombatTour({ parryPhase: 'windup', parryCounterKind: 'any', hasMarked: true })
      ).toBe('combat_counter_bar');
      expect(
        pickRelevantCombatTour({ parryPhase: 'windup', parryCounterKind: 'color', hasMarked: true })
      ).toBe('combat_counter_specific');

      // Calm or Staggered Parry must NOT block fallthrough to Surge, Evolved, Snare, Hazard, Marked, or Belt
      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', surgeActive: true, hasMarked: true })
      ).toBe('combat_shading_surge');
      expect(
        pickRelevantCombatTour({ parryPhase: 'staggered', hasEvolvedWeapon: true, hasSnare: true })
      ).toBe('combat_evolution_ignited');
      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', hasSnare: true, hasHazard: true })
      ).toBe('combat_snare_card');
      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', hasHazard: true, hasMarked: true })
      ).toBe('combat_hazards_board');
      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', hasMarked: true, hasWeapons: true })
      ).toBe('combat_marked_cards');
      expect(
        pickRelevantCombatTour({ parryPhase: 'calm', hasWeapons: true })
      ).toBe('combat_weapon_belt');
      expect(pickRelevantCombatTour({ parryPhase: 'calm' })).toBe('combat_first_battle');
    });
  });

  describe('Pure geometry (cutout path, 4-band interactive scrim, corner dodge & hand)', () => {
    const screen = { width: 375, height: 667 };
    const insets = { top: 20, right: 0, bottom: 16, left: 0 };

    it('builds a valid evenodd SVG cutout path with inner rounded rect', () => {
      const path = buildSpotlightSvgPath(screen, {
        x: 40,
        y: 200,
        width: 295,
        height: 44,
        radius: 12,
      });
      expect(path).toContain('M0 0 H375 V667 H0 Z');
      expect(path).toContain('A12 12');
    });

    it('computes 4 non-overlapping scrim bands leaving the target hole open for real clicks', () => {
      const hole = { x: 50, y: 200, width: 120, height: 60 };
      const bands = computeScrimBands(hole, screen);
      expect(bands.top).toEqual({ x: 0, y: 0, width: 375, height: 200 });
      expect(bands.bottom).toEqual({ x: 0, y: 260, width: 375, height: 407 });
      expect(bands.left).toEqual({ x: 0, y: 200, width: 50, height: 60 });
      expect(bands.right).toEqual({ x: 170, y: 200, width: 205, height: 60 });
    });

    it('keeps combat speaker TOP-LEFT by default and dodges to bottom-left only when target is in the top band', () => {
      const lowerBoardCard = { x: 100, y: 380, width: 90, height: 110 };
      const dockBoard = resolveDialogueDock('combat-top-left', lowerBoardCard, screen, insets);
      expect(dockBoard.avatarSide).toBe('left');
      expect(dockBoard.vertical).toBe('top');
      expect(dockBoard.dodged).toBe(false);

      const topBar = { x: 20, y: 44, width: 335, height: 32 };
      const dockTop = resolveDialogueDock('combat-top-left', topBar, screen, insets);
      expect(dockTop.avatarSide).toBe('left');
      expect(dockTop.vertical).toBe('bottom');
      expect(dockTop.dodged).toBe(true);
    });

    it('keeps menu speaker BOTTOM-RIGHT by default and dodges to top-right when target is near the bottom', () => {
      const topCard = { x: 20, y: 90, width: 335, height: 80 };
      const dockMenu = resolveDialogueDock('menu-bottom-right', topCard, screen, insets);
      expect(dockMenu.avatarSide).toBe('right');
      expect(dockMenu.vertical).toBe('bottom');
      expect(dockMenu.dodged).toBe(false);

      const bottomCta = { x: 20, y: 580, width: 335, height: 54 };
      const dockBottom = resolveDialogueDock('menu-bottom-right', bottomCta, screen, insets);
      expect(dockBottom.avatarSide).toBe('right');
      expect(dockBottom.vertical).toBe('top');
      expect(dockBottom.dodged).toBe(true);
    });

    it('places the pointing hand cleanly inside screen bounds', () => {
      const hole = { x: 120, y: 560, width: 140, height: 48 };
      const dock = resolveDialogueDock('menu-bottom-right', hole, screen, insets);
      const hand = resolveHandPlacement(hole, screen, dock);
      expect(hand.x).toBeGreaterThanOrEqual(8);
      expect(hand.x).toBeLessThanOrEqual(screen.width - 44);
      expect(hand.y).toBeGreaterThanOrEqual(8);
      expect(hand.y).toBeLessThanOrEqual(screen.height - 44);
    });
  });

  describe('Shared MMKV persistence', () => {
    it('tracks seen guides, supports disabling all guides, and resets cleanly', () => {
      expect(SpotlightStorage.hasSeen('combat_counter_bar')).toBe(false);
      SpotlightStorage.markSeen('combat_counter_bar');
      expect(SpotlightStorage.hasSeen('combat_counter_bar')).toBe(true);

      SpotlightStorage.setDisabled(true);
      expect(SpotlightStorage.isDisabled()).toBe(true);

      SpotlightStorage.resetAll();
      expect(SpotlightStorage.hasSeen('combat_counter_bar')).toBe(false);
      expect(SpotlightStorage.isDisabled()).toBe(false);
    });
  });

  describe('End-to-end provider, interactive tap-target, smart gating & exit-all', () => {
    const Harness: React.FC<{
      onReady: (ctx: SpotlightContextValue) => void;
      onCampPress?: () => void;
    }> = ({ onReady, onCampPress }) => {
      const ctx = useSpotlight();
      useEffect(() => {
        onReady(ctx);
      }, [ctx, onReady]);

      const parryRef = useSpotlightTarget('combat:parry-bar', {
        measure: async () => ({ x: 16, y: 260, width: 343, height: 26 }),
      });
      const campRef = useSpotlightTarget('map:camp-btn', {
        measure: async () => ({ x: 240, y: 580, width: 110, height: 52 }),
      });

      return (
        <View>
          <View ref={parryRef} testID="harness-parry" />
          <View ref={campRef}>
            <TouchableOpacity
              testID="harness-camp-btn"
              onPress={() => {
                ctx.notifyTargetActivated('map:camp-btn');
                onCampPress?.();
              }}
            >
              <Text>Camp</Text>
            </TouchableOpacity>
          </View>
          <SpotlightTarget id="unused:slot">
            <Text>Plain slot</Text>
          </SpotlightTarget>
          <SpotlightHelpButton tourId="combat_counter_bar" testID="harness-help-btn" />
        </View>
      );
    };

    it('runs a multi-step combat tour with speaker on the LEFT, marks seen, and blocks repeat auto-trigger', async () => {
      let api!: SpotlightContextValue;
      const utils = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider initialSpeaker="Sly Fox">
            <Harness onReady={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );

      act(() => {
        expect(api.triggerTour('combat_counter_bar')).toBe(true);
      });

      await waitFor(() => {
        expect(utils.getByTestId('spotlight-overlay')).toBeTruthy();
      });

      expect(utils.getByTestId('spotlight-speaker-left')).toBeTruthy();
      expect(utils.getByText('Incoming Enemy Attack!')).toBeTruthy();

      // Advance to Step 2 (Perfect Parry)
      fireEvent.press(utils.getByTestId('spotlight-next'));
      await waitFor(() => {
        expect(utils.getByText(/Gold Zone = Perfect Parry/)).toBeTruthy();
      });

      // Finish tour
      fireEvent.press(utils.getByTestId('spotlight-next'));
      await waitFor(() => {
        expect(utils.queryByTestId('spotlight-overlay')).toBeNull();
      });

      expect(SpotlightStorage.hasSeen('combat_counter_bar')).toBe(true);

      // Should NOT auto-trigger again
      act(() => {
        expect(api.triggerTour('combat_counter_bar')).toBe(false);
      });

      // Manual ? Help button CAN replay anytime!
      fireEvent.press(utils.getByTestId('harness-help-btn'));
      await waitFor(() => {
        expect(utils.getByTestId('spotlight-overlay')).toBeTruthy();
      });
    });

    it('runs an interactive tap-target menu tour with speaker on the RIGHT, animated PointingHand, and real target click-through', async () => {
      let api!: SpotlightContextValue;
      const onCampPress = jest.fn();
      const utils = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider initialSpeaker="Corgi">
            <Harness onReady={c => { api = c; }} onCampPress={onCampPress} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );

      // Smart gate `when: () => false` suppresses launch cleanly
      act(() => {
        expect(api.triggerTour('adv_camp_nudge', { when: () => false })).toBe(false);
      });

      act(() => {
        expect(api.triggerTour('adv_camp_nudge', { when: () => true })).toBe(true);
      });

      await waitFor(() => {
        expect(utils.getByTestId('spotlight-pointing-hand')).toBeTruthy();
      });

      expect(utils.getByTestId('spotlight-speaker-right')).toBeTruthy();
      expect(utils.getByTestId('spotlight-tap-prompt')).toBeTruthy();

      // Clicking the real target executes its handler AND completes the guide!
      fireEvent.press(utils.getByTestId('harness-camp-btn'));
      expect(onCampPress).toHaveBeenCalledTimes(1);

      await waitFor(() => {
        expect(utils.queryByTestId('spotlight-overlay')).toBeNull();
      });
      expect(SpotlightStorage.hasSeen('adv_camp_nudge')).toBe(true);
    });

    it('lets the player exit tutorials completely via "Exit guides" and blocks all future auto-guides', async () => {
      let api!: SpotlightContextValue;
      const utils = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <SpotlightAppProvider>
            <Harness onReady={c => { api = c; }} />
          </SpotlightAppProvider>
        </SafeAreaProvider>
      );

      act(() => {
        expect(api.triggerTour('combat_counter_bar')).toBe(true);
      });

      await waitFor(() => {
        expect(utils.getByTestId('spotlight-exit-all')).toBeTruthy();
      });

      fireEvent.press(utils.getByTestId('spotlight-exit-all'));

      await waitFor(() => {
        expect(utils.queryByTestId('spotlight-overlay')).toBeNull();
      });

      expect(SpotlightStorage.isDisabled()).toBe(true);

      // Future auto-tours stay silent until re-enabled in Settings
      act(() => {
        expect(api.triggerTour('adv_camp_nudge')).toBe(false);
      });

      act(() => {
        api.resetAllGuides();
      });
      expect(SpotlightStorage.isDisabled()).toBe(false);
    });
  });
});
