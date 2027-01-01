/**
 * /dev Studio Index Hub: links to every live studio, with 1-click preset shortcuts.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import Icon, { type IconName } from '@/components/Icon';
import { SPOTLIGHT_CATALOG } from '@/spotlight/catalog';
import { STUDIO_THEME as T, StudioChip, StudioHeader, studioStyles } from '@/dev/studioUi';

interface StudioPreset { label: string; href: string; testID: string }
interface StudioCard { id: string; title: string; route: string; icon: IconName; blurb: string; presets?: StudioPreset[] }

export const DEV_STUDIOS: readonly StudioCard[] = [
  {
    id: 'lab', title: 'Summit Peak Studio', route: '/dev/lab', icon: 'lorc/mountaintop',
    blurb: 'Open any screen of a climb a bot has really played: pick the floor, hero, seed, difficulty and crew.',
    presets: [
      { label: 'Demo', href: '/dev/lab?view=demo', testID: 'dev-preset-lab-demo' },
      { label: 'Fight', href: '/dev/lab?view=fight&floor=5', testID: 'dev-preset-lab-fight' },
      { label: 'Shop', href: '/dev/lab?view=shop&floor=5', testID: 'dev-preset-lab-shop' },
      { label: 'Win', href: '/dev/lab?view=victory&crew=4', testID: 'dev-preset-lab-win' },
      { label: 'Loss', href: '/dev/lab?view=defeat', testID: 'dev-preset-lab-loss' },
    ],
  },
  { id: 'sound', title: 'Audio & Mastering Studio', route: '/dev/sound', icon: 'delapouite/sound-on', blurb: 'Audition every weapon voice, the evolution themes, phone-speaker EQ, and adaptive tracks.' },
  { id: 'fighters', title: 'Critter & Relic Studio', route: '/dev/fighters', icon: 'lorc/cat', blurb: 'Pet, poke, and stress-test all 15 heroes, the foes’ rigs, wear-and-tear states, and Weapon avatars.' },
  { id: 'rig-studio', title: 'Skeletal Rig & Fit-Matrix Studio', route: '/dev/rig-studio', icon: 'delapouite/jester-hat', blurb: 'Inspect the 6xCosmetic Fit Matrix (hats, shades, outfits, capes, props), all 23 gameplay emotions, emotes, and silhouette audits.' },
  { id: 'items', title: 'Items', route: '/dev/items', icon: 'lorc/magnifying-glass', blurb: 'Every weapon, item and craft, with the page behind its "?".' },
  { id: 'looks', title: 'Looks', route: '/dev/looks', icon: 'delapouite/jester-hat', blurb: 'All 45 looks of Summit Peak, each worn by the hero who wins it.' },
  { id: 'link-card', title: 'Link Picture', route: '/dev/link-card', icon: 'lorc/cat', blurb: 'What a chat shows for a link to trioevo.com. `npm run store:link-card` photographs it.' },
  { id: 'living-items', title: 'Living Items Studio', route: '/dev/living-items', icon: 'lorc/jellyfish', blurb: 'All 24 painted things with a life of their own, worn by the heroes. Tap one to set it off.' },
  { id: 'svg-pipeline', title: 'Nano Banana → Omni → SVG Pipeline', route: '/dev/svg-pipeline', icon: 'caro-asercion/axolotl', blurb: 'Step-by-step interactive walkthrough comparing original Google Doc art, Pose0, Gemini Omni 1.2 Flash video studies, and live 60fps 100% programmatic SVG.' },
  { id: 'analytics', title: 'Balance & Telemetry Studio', route: '/dev/analytics', icon: 'delapouite/chart', blurb: 'Inspect 1.00× weapon/evolution power multipliers, Balance Eras, and Sim-vs-Live telemetry.' },
  { id: 'spotlight', title: 'Spotlight Coach Studio', route: '/dev/spotlight', icon: 'lorc/light-bulb', blurb: `Preview all ${SPOTLIGHT_CATALOG.length} guided spotlights, combat top-left freezes, menu bottom-right dialogues, and interactive pointing-hand steps.` },
];

export default function DevStudioHub() {
  return (
    <View style={studioStyles.root} testID="dev-studio-hub">
      <StudioHeader
        eyebrow="TRIOEVO · __DEV__"
        title="STUDIO HUB"
        onBack={() => router.push('/')}
        backTestID="dev-hub-home"
        backLabel="Back to TrioEvo"
      />

      <ScrollView contentContainerStyle={st.body}>
        {DEV_STUDIOS.map(studio => (
          <View key={studio.id} style={studioStyles.card} testID={`dev-studio-card-${studio.id}`}>
            <TouchableOpacity
              testID={`dev-studio-link-${studio.id}`}
              onPress={() => router.push(studio.route as never)}
              activeOpacity={0.85}
              style={st.cardHead}
              accessibilityRole="button"
              accessibilityLabel={`Open ${studio.title}`}
            >
              <View style={st.iconBox}><Icon name={studio.icon} size={24} color={T.ink} /></View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={st.cardTitle} numberOfLines={2}>{studio.title}</Text>
                <Text style={st.cardRoute} numberOfLines={1}>{studio.route.split('?')[0]}</Text>
              </View>
              <Text style={st.chevron}>›</Text>
            </TouchableOpacity>
            <Text style={st.cardBlurb}>{studio.blurb}</Text>
            {studio.presets && studio.presets.length > 0 && (
              <View style={[studioStyles.chipRow, { paddingTop: 2 }]}>
                {studio.presets.map(p => (
                  <StudioChip key={p.testID} testID={p.testID} label={p.label} onPress={() => router.push(p.href as never)} />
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
  body: { padding: 14, gap: 12, maxWidth: 620, width: '100%', alignSelf: 'center' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBox: { width: 44, height: 44, borderRadius: 10, borderWidth: 2, borderColor: T.ink, backgroundColor: T.paper, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { flexShrink: 1, fontSize: 15, fontWeight: '900', color: T.ink },
  cardRoute: { flexShrink: 1, fontSize: 11, fontWeight: '700', color: T.teal },
  chevron: { fontSize: 22, fontWeight: '900', color: T.ink, opacity: 0.55 },
  cardBlurb: { fontSize: 12.5, lineHeight: 17, color: T.ink, opacity: 0.85 },
});
