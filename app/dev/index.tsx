/**
 * /dev Studio Index Hub.
 *
 * Links cleanly to all 7 live studios with 1-click preset shortcuts:
 *   /dev/adventure, /dev/summit, /dev/fx, /dev/sound, /dev/fighters,
 *   /dev/results, /dev/analytics
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import Icon, { type IconName } from '@/components/Icon';
import { COLORS } from '@/utils/colors';
import { SPOTLIGHT_CATALOG } from '@/spotlight/catalog';
import {
  countActiveDevOverrides,
  getDevOverrides,
  resetDevOverrides,
  subscribeDevOverrides,
  type DevOverrides,
} from '@/adventure/engine/devOverrides';

interface StudioPreset {
  label: string;
  href: string;
  testID: string;
}

interface StudioCard {
  id: string;
  title: string;
  route: string;
  icon: IconName;
  blurb: string;
  presets?: StudioPreset[];
}

export const DEV_STUDIOS: readonly StudioCard[] = [
  {
    id: 'adventure',
    title: 'Adventure Combat Studio',
    route: '/dev/adventure?save=maxed',
    icon: 'lorc/crossed-swords',
    blurb: 'Jump straight into any of the 59 campaign levels (+ 1-4D sandbox) with custom weapons or seeds.',
    presets: [
      { label: '1-4D Sandbox', href: '/dev/adventure?save=maxed&level=1-4D', testID: 'dev-preset-sandbox' },
      { label: '1-10 Boss', href: '/dev/adventure?save=before:1-10&level=1-10', testID: 'dev-preset-1-10' },
      { label: '3-1 Surge', href: '/dev/adventure?save=maxed&level=3-1', testID: 'dev-preset-3-1' },
      { label: '5-5 Hydra', href: '/dev/adventure?save=maxed&level=5-5', testID: 'dev-preset-5-5' },
    ],
  },
  {
    id: 'summit',
    title: 'Starfall Summit Studio',
    route: '/dev/summit?start=true',
    icon: 'lorc/mountaintop',
    blurb: 'Launch Starfall Summit climbs across Acts 1–3, Ascension tiers, full 6/6 belts, and fast Evolution tests.',
    presets: [
      { label: 'Act 1 Fight', href: '/dev/summit?start=true&fight=true', testID: 'dev-preset-summit-fight' },
      { label: '6/6 Full Belt', href: '/dev/summit?start=true&fight=true&fullBelt=true&evo=true', testID: 'dev-preset-summit-belt' },
      { label: 'Act 3 Map', href: '/dev/summit?start=true&act=3', testID: 'dev-preset-summit-act3' },
    ],
  },
  {
    id: 'rewards',
    title: 'Victory, Rewards & Summit Studio',
    route: '/dev/rewards',
    icon: 'lorc/trophy',
    blurb: 'Interactive 1-tap menu for Adventure Win/Rewards (1★–3★, outfits, fighter unlock), Summit Floor Drafts, 1P–8P End Screens, Highlight Reel & Crew Photo.',
    presets: [
      { label: '3★ Adventure', href: '/dev/rewards?tab=adventure&preset=star3', testID: 'dev-preset-rewards-adv' },
      { label: 'Boss Floor Draft', href: '/dev/rewards?tab=floor&floor=boss', testID: 'dev-preset-rewards-boss' },
      { label: '3P Summit Win', href: '/dev/rewards?tab=summit&crew=3', testID: 'dev-preset-rewards-3p' },
      { label: 'Highlight Reel', href: '/dev/rewards?tab=summit&crew=3&modal=reel', testID: 'dev-preset-rewards-reel' },
      { label: 'Crew Photo', href: '/dev/rewards?tab=summit&crew=3&modal=photo', testID: 'dev-preset-rewards-photo' },
    ],
  },
  {
    id: 'fx',
    title: 'Effects & Slow-Mo Studio',
    route: '/dev/fx',
    icon: 'lorc/bright-explosion',
    blurb: 'Tune the Finishing Blow Feel Lab (real-time slow-mo duration, speed, VFX weight, edge bounce) and inspect every combat event.',
    presets: [
      { label: 'Finisher Feel Lab', href: '/dev/fx?focus=finisher', testID: 'dev-preset-finisher-lab' },
      { label: 'FX & Audio Grading', href: '/fx-feedback', testID: 'dev-preset-fx-feedback' },
    ],
  },
  {
    id: 'sound',
    title: 'Audio & Mastering Studio',
    route: '/dev/sound',
    icon: 'delapouite/sound-on',
    blurb: 'Audition all 60 weapon voices, 180 weapon evolution themes, phone-speaker EQ, and adaptive tracks.',
  },
  {
    id: 'fighters',
    title: 'Critter & Relic Studio',
    route: '/dev/fighters',
    icon: 'lorc/cat',
    blurb: 'Pet, poke, and stress-test all 6 Fighters, custom Enemy rigs, wear-and-tear states, and Weapon avatars.',
  },
  {
    id: 'rig-studio',
    title: 'Skeletal Rig & Fit-Matrix Studio',
    route: '/dev/rig-studio',
    icon: 'delapouite/jester-hat',
    blurb: 'Inspect the 6xCosmetic Fit Matrix (hats, shades, outfits, capes, props), all 23 gameplay emotions, emotes, and silhouette audits.',
  },
  {
    id: 'svg-pipeline',
    title: 'Nano Banana → Omni → SVG Pipeline',
    route: '/dev/svg-pipeline',
    icon: 'caro-asercion/axolotl',
    blurb: 'Step-by-step interactive walkthrough comparing original Google Doc art, Pose0, Gemini Omni 1.2 Flash video studies, and live 60fps 100% programmatic SVG.',
  },
  {
    id: '3d-sandbox',
    title: '3D Toon Cel Sandbox (Phase 1)',
    route: '/dev/3d-sandbox',
    icon: 'lorc/cubes',
    blurb: 'Interactive 360° Three.js 2D-cel Axolotl (Track A: Blender 5.3 + Dream Loop 8.2/10 PASS) side-by-side with Omni 1.2 Flash clips, CheekPuff morph & 6 cosmetic sockets.',
  },
  {
    id: 'results',
    title: 'Results & Reveal Studio',
    route: '/dev/results',
    icon: 'lorc/trophy',
    blurb: 'Preview star stamps, unlock reveals, defeat screens, and post-battle pacing.',
  },
  {
    id: 'analytics',
    title: 'Balance & Telemetry Studio',
    route: '/dev/analytics',
    icon: 'delapouite/chart',
    blurb: 'Inspect 1.00× weapon/evolution power multipliers, Balance Eras, and Sim-vs-Live telemetry.',
  },
  {
    id: 'synergy',
    title: 'Synergy Graph Studio',
    route: '/dev/synergy',
    icon: 'lorc/linked-rings',
    blurb: 'Explore all 30 live Synergy nodes, 60 weapons × 180 evolutions, mechanical-honesty scorecard, and belt builder.',
  },
  {
    id: 'spotlight',
    title: 'Spotlight Coach Studio',
    route: '/dev/spotlight',
    icon: 'lorc/light-bulb',
    blurb: `Preview all ${SPOTLIGHT_CATALOG.length} guided spotlights, combat top-left freezes, menu bottom-right dialogues, and interactive pointing-hand steps.`,
  },
];

const INK = COLORS.slateCharcoal;

export default function DevStudioHub() {
  const [overrides, setOverrides] = useState<DevOverrides>(() => getDevOverrides());

  useEffect(() => subscribeDevOverrides(setOverrides), []);

  const activeOverrides = countActiveDevOverrides(overrides);

  return (
    <View style={st.root} testID="dev-studio-hub">
      <View style={st.header}>
        <TouchableOpacity
          testID="dev-hub-home"
          onPress={() => router.push('/')}
          style={st.backBtn}
          accessibilityLabel="Back to NShapes"
        >
          <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.eyebrow}>NSHAPES · __DEV__</Text>
          <Text style={st.title} numberOfLines={1}>STUDIO HUB</Text>
        </View>
        {activeOverrides > 0 && (
          <TouchableOpacity
            testID="dev-hub-reset-overrides"
            onPress={resetDevOverrides}
            style={st.overridePill}
          >
            <Text style={st.overridePillText}>Reset {activeOverrides} Overrides</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView contentContainerStyle={st.body}>
        <View style={st.statusStrip}>
          <Text style={st.statusText}>
            Slow-Mo: {overrides.slowMoRate}× · Active Overrides: {activeOverrides}
          </Text>
        </View>

        {DEV_STUDIOS.map(studio => (
          <View key={studio.id} style={st.card} testID={`dev-studio-card-${studio.id}`}>
            <TouchableOpacity
              testID={`dev-studio-link-${studio.id}`}
              onPress={() => router.push(studio.route as never)}
              activeOpacity={0.85}
              style={st.cardHead}
              accessibilityRole="button"
              accessibilityLabel={`Open ${studio.title}`}
            >
              <View style={st.iconBox}>
                <Icon name={studio.icon} size={24} color={INK} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={st.cardTitle} numberOfLines={2}>{studio.title}</Text>
                <Text style={st.cardRoute} numberOfLines={1}>{studio.route.split('?')[0]}</Text>
              </View>
              <Text style={st.chevron}>›</Text>
            </TouchableOpacity>
            <Text style={st.cardBlurb}>{studio.blurb}</Text>

            {studio.presets && studio.presets.length > 0 && (
              <View style={st.presetRow}>
                {studio.presets.map(preset => (
                  <TouchableOpacity
                    key={preset.testID}
                    testID={preset.testID}
                    onPress={() => router.push(preset.href as never)}
                    style={st.presetChip}
                    activeOpacity={0.85}
                  >
                    <Text style={st.presetText}>{preset.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.paperBeige,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: COLORS.actionYellow,
    borderBottomWidth: 2,
    borderBottomColor: INK,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.5,
    color: INK,
    opacity: 0.7,
  },
  title: {
    flexShrink: 1,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1.4,
    color: INK,
  },
  overridePill: {
    backgroundColor: '#DC2626',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  overridePillText: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.canvasWhite,
  },
  body: {
    padding: 14,
    gap: 12,
    maxWidth: 620,
    width: '100%',
    alignSelf: 'center',
  },
  statusStrip: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '800',
    color: INK,
  },
  card: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 12,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 12,
    gap: 8,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '900',
    color: INK,
  },
  cardRoute: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '700',
    color: '#0F766E',
  },
  chevron: {
    fontSize: 22,
    fontWeight: '900',
    color: INK,
    opacity: 0.55,
  },
  cardBlurb: {
    fontSize: 12.5,
    lineHeight: 17,
    color: INK,
    opacity: 0.85,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 2,
  },
  presetChip: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  presetText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: INK,
  },
});
