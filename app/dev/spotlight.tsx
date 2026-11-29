/**
 * Dev Spotlight Coach Studio (/dev/spotlight)
 *
 * Interactive playground & catalog inspector for all NShapes Spotlight Coach
 * walkthroughs. Supports:
 * - Instant preview of Combat Top-Left (Counter Bar, Marked Cards, Board) spotlights
 * - Instant preview of Menu Bottom-Right (with real tap-target click-through + animated hand!)
 * - Live seen/unseen state inspection, 1-tap Reset All, and deep-links to live Adventure & Summit guides.
 */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import Icon from '@/components/Icon';
import { COLORS } from '@/utils/colors';
import {
  SPOTLIGHT_CATALOG,
  SpotlightTarget,
  useSpotlight,
} from '@/spotlight';
import type { CharacterName } from '@/types';
import { FIGHTERS } from '@/adventure/data/fighters';

const INK = COLORS.slateCharcoal;

export default function DevSpotlightStudio() {
  const spotlight = useSpotlight();
  const [tapCount, setTapCount] = useState(0);
  const [fighter, setFighter] = useState<CharacterName>(spotlight.speaker);

  const selectFighter = (name: CharacterName) => {
    setFighter(name);
    spotlight.setSpeaker(name);
  };

  return (
    <View style={st.root} testID="dev-spotlight-studio">
      <View style={st.header}>
        <TouchableOpacity
          testID="dev-spotlight-back"
          onPress={() => router.replace('/dev')}
          style={st.backBtn}
          accessibilityLabel="Back to dev hub"
        >
          <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.eyebrow}>SPOTLIGHT COACH STUDIO</Text>
          <Text style={st.title} numberOfLines={1}>
            {SPOTLIGHT_CATALOG.length} Guided Tours
          </Text>
        </View>
        <TouchableOpacity
          testID="dev-spotlight-reset"
          onPress={() => spotlight.resetAllGuides()}
          style={st.resetBtn}
        >
          <Text style={st.resetBtnText}>Reset Seen</Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={st.content}>
        {/* Speaker selector */}
        <View style={st.card}>
          <Text style={st.sectionTitle}>SPEAKING FIGHTER</Text>
          <View style={st.chipRow}>
            {FIGHTERS.map(f => {
              const on = f.name === fighter;
              return (
                <TouchableOpacity
                  key={f.name}
                  testID={`dev-spotlight-fighter-${f.name}`}
                  onPress={() => selectFighter(f.name)}
                  style={[st.chip, on && st.chipOn]}
                >
                  <Text style={[st.chipText, on && st.chipTextOn]}>{f.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Live sandbox targets for motion capture & instant manual testing */}
        <View style={st.card}>
          <Text style={st.sectionTitle}>LIVE SPOTLIGHT SANDBOX</Text>
          <Text style={st.sub}>
            Test both Combat Top-Left freezes and Menu Bottom-Right interactive tap-through steps right here!
          </Text>

          <View style={st.sandboxGrid}>
            <SpotlightTarget id="combat:parry-bar">
              <View style={st.mockParryBar} testID="sandbox-parry-bar">
                <Icon name="lorc/sword-clash" size={14} color="#7F1D1D" noShadow />
                <Text style={st.mockParryText}>BOSS SLAM · ANY SET · 3.2s</Text>
              </View>
            </SpotlightTarget>

            <SpotlightTarget id="combat:card-marked">
              <View style={st.mockMarkedCard} testID="sandbox-marked-card">
                <Icon name="lorc/archery-target" size={18} color="#DC2626" noShadow />
                <Text style={st.mockMarkedText}>Marked Card Target</Text>
              </View>
            </SpotlightTarget>

            <SpotlightTarget id="map:camp-btn">
              <TouchableOpacity
                testID="sandbox-interactive-btn"
                onPress={() => {
                  setTapCount(c => c + 1);
                  spotlight.notifyTargetActivated('map:camp-btn');
                }}
                style={st.mockCampBtn}
              >
                <Icon name="lorc/campfire" size={16} color={INK} noShadow />
                <Text style={st.mockCampText}>
                  Interactive Camp Button (tapped {tapCount}×)
                </Text>
              </TouchableOpacity>
            </SpotlightTarget>
          </View>

          <View style={st.btnRow}>
            <TouchableOpacity
              testID="sandbox-launch-combat"
              onPress={() => spotlight.triggerTour('combat_counter_bar', { force: true, speaker: fighter })}
              style={st.actionBtn}
            >
              <Text style={st.actionBtnText}>Combat Top-Left (Counter Bar)</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="sandbox-launch-marked"
              onPress={() => spotlight.triggerTour('combat_marked_cards', { force: true, speaker: fighter })}
              style={st.actionBtn}
            >
              <Text style={st.actionBtnText}>Combat Top-Left (Marked Card)</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="sandbox-launch-menu"
              onPress={() => spotlight.triggerTour('adv_camp_nudge', { force: true, speaker: fighter })}
              style={[st.actionBtn, st.actionBtnTeal]}
            >
              <Text style={[st.actionBtnText, { color: COLORS.canvasWhite }]}>
                Menu Bottom-Right + Hand
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Live routes with ?guides=true */}
        <View style={st.card}>
          <Text style={st.sectionTitle}>LAUNCH FULL MODE WITH GUIDES ON</Text>
          <View style={st.btnRow}>
            <TouchableOpacity
              testID="dev-spotlight-go-adv"
              onPress={() => router.push('/dev/adventure?save=before:1-7&guides=true')}
              style={st.actionBtn}
            >
              <Text style={st.actionBtnText}>Adventure 1-7 (Skills & Camp)</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="dev-spotlight-go-summit"
              onPress={() => router.push('/dev/summit?start=true&guides=true')}
              style={[st.actionBtn, st.actionBtnTeal]}
            >
              <Text style={[st.actionBtnText, { color: COLORS.canvasWhite }]}>
                Starfall Summit Climb
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Full catalog status list */}
        <View style={st.card}>
          <Text style={st.sectionTitle}>
            CATALOG ({spotlight.persisted.seenIds.length}/{SPOTLIGHT_CATALOG.length} SEEN ·{' '}
            {spotlight.persisted.disabledAll ? 'MUTED' : 'ACTIVE'})
          </Text>
          {SPOTLIGHT_CATALOG.map(tour => {
            const seen = spotlight.persisted.seenIds.includes(tour.id);
            return (
              <View key={tour.id} style={st.catalogRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.catalogTitle} numberOfLines={1}>
                    {tour.label} ({tour.steps.length} step{tour.steps.length === 1 ? '' : 's'})
                  </Text>
                  <Text style={st.catalogSub}>
                    {tour.id} · {tour.speakerPosition} · {tour.modes.join('+')}
                  </Text>
                </View>
                <View style={[st.statusPill, seen && st.statusPillSeen]}>
                  <Text style={st.statusText}>{seen ? 'SEEN' : 'NEW'}</Text>
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBeige },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 2,
    borderBottomColor: INK,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 1.2, color: '#8A5A00' },
  title: { flexShrink: 1, fontSize: 18, fontWeight: '900', color: INK },
  resetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
  },
  resetBtnText: { fontSize: 12, fontWeight: '900', color: INK },
  content: { padding: 14, gap: 12, paddingBottom: 36 },
  card: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 12,
    gap: 10,
  },
  sectionTitle: { fontSize: 11, fontWeight: '900', letterSpacing: 1.1, color: '#6B655D' },
  sub: { fontSize: 13, fontWeight: '600', color: INK, lineHeight: 18 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
  },
  chipOn: { backgroundColor: COLORS.actionYellow },
  chipText: { fontSize: 12, fontWeight: '800', color: INK },
  chipTextOn: { color: '#121212' },
  sandboxGrid: { gap: 10, paddingVertical: 4 },
  mockParryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 30,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: '#B91C1C',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 12,
  },
  mockParryText: { fontSize: 11.5, fontWeight: '900', color: '#7F1D1D' },
  mockMarkedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 2.5,
    borderColor: '#DC2626',
    backgroundColor: COLORS.canvasWhite,
  },
  mockMarkedText: { fontSize: 13.5, fontWeight: '900', color: INK },
  mockCampBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
  },
  mockCampText: { fontSize: 13.5, fontWeight: '900', color: INK },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
  },
  actionBtnTeal: { backgroundColor: '#0F766E' },
  actionBtnText: { fontSize: 12, fontWeight: '900', color: INK },
  catalogRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: '#E6E0D6',
  },
  catalogTitle: { flexShrink: 1, fontSize: 13, fontWeight: '800', color: INK },
  catalogSub: { fontSize: 11, fontWeight: '600', color: '#6B655D' },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: COLORS.actionYellow,
    borderWidth: 1,
    borderColor: INK,
  },
  statusPillSeen: { backgroundColor: '#D4F4EE', borderColor: '#0F766E' },
  statusText: { fontSize: 10, fontWeight: '900', color: INK },
});
