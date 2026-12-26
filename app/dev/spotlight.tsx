/**
 * Dev Spotlight Coach Studio (/dev/spotlight): playground & catalog inspector for Spotlight Coach.
 */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import Icon from '@/components/Icon';
import { SPOTLIGHT_CATALOG, SpotlightTarget, useSpotlight } from '@/spotlight';
import type { CharacterName } from '@/types';
import { CANONICAL_FIGHTER_LIST } from '@/utils/fighterRoster';
import { STUDIO_THEME as T, StudioChip, StudioHeader, StudioPanel, studioStyles } from '@/dev/studioUi';

export default function DevSpotlightStudio() {
  const spotlight = useSpotlight();
  const [tapCount, setTapCount] = useState(0);
  const [fighter, setFighter] = useState<CharacterName>(spotlight.speaker);

  const selectFighter = (name: CharacterName) => {
    setFighter(name);
    spotlight.setSpeaker(name);
  };

  return (
    <View style={studioStyles.root} testID="dev-spotlight-studio">
      <StudioHeader
        eyebrow="SPOTLIGHT COACH STUDIO"
        title={`${SPOTLIGHT_CATALOG.length} Guided Tours`}
        bg={T.ivory}
        eyebrowColor="#8A5A00"
        roundBack={false}
        onBack={() => router.replace('/dev')}
        backTestID="dev-spotlight-back"
        backLabel="Back to dev hub"
        right={
          <StudioChip testID="dev-spotlight-reset" tone="preset" label="Reset Seen" onPress={() => spotlight.resetAllGuides()} />
        }
      />

      <ScrollView style={{ flex: 1 }} contentContainerStyle={st.content}>
        <StudioPanel title="SPEAKING FIGHTER" style={st.card} titleStyle={st.mutedTitle}>
          <View style={studioStyles.chipRow}>
            {CANONICAL_FIGHTER_LIST.map(f => (
              <StudioChip
                key={f}
                tone="pill"
                testID={`dev-spotlight-fighter-${f}`}
                label={f}
                active={f === fighter}
                onPress={() => selectFighter(f)}
              />
            ))}
          </View>
        </StudioPanel>

        <StudioPanel title="LIVE SPOTLIGHT SANDBOX" style={st.card} titleStyle={st.mutedTitle}>
          <Text style={st.sub}>
            Try the guides here: the calm menu ones on the right, the fight ones on the left.
          </Text>
          <View style={st.sandboxGrid}>
            <SpotlightTarget id="lab:shop-coins">
              <View style={st.mockShopBar}>
                <Icon name="lorc/crown-coin" size={14} color="#7F1D1D" noShadow />
                <Text style={st.mockShopText}>Coins</Text>
              </View>
            </SpotlightTarget>
            <SpotlightTarget id="lab:shop-offers">
              <View style={st.mockShopBar} testID="sandbox-shop">
                <Icon name="lorc/swap-bag" size={14} color="#7F1D1D" noShadow />
                <Text style={st.mockShopText}>Shop offers</Text>
              </View>
            </SpotlightTarget>
            <SpotlightTarget id="lab:card-marked">
              <View style={st.mockMarkedCard} testID="sandbox-marked-card">
                <Icon name="lorc/archery-target" size={18} color="#DC2626" noShadow />
                <Text style={st.mockTargetText}>Marked Card Target</Text>
              </View>
            </SpotlightTarget>
            <SpotlightTarget id="lab:retry-floor">
              <TouchableOpacity
                testID="sandbox-interactive-btn"
                onPress={() => { setTapCount(c => c + 1); spotlight.notifyTargetActivated('lab:retry-floor'); }}
                style={st.mockRetryBtn}
              >
                <Icon name="lorc/campfire" size={16} color={T.ink} noShadow />
                <Text style={st.mockTargetText}>Retry button (tapped {tapCount}×)</Text>
              </TouchableOpacity>
            </SpotlightTarget>
          </View>

          <View style={st.btnRow}>
            <StudioChip testID="sandbox-launch-shop" tone="preset" label="Menu Bottom-Right (Shop)" onPress={() => spotlight.triggerTour('lab_shop_intro', { force: true, speaker: fighter })} />
            <StudioChip testID="sandbox-launch-marked" tone="preset" label="Combat Top-Left (Marked Card)" onPress={() => spotlight.triggerTour('lab_marked_card', { force: true, speaker: fighter })} />
            <StudioChip testID="sandbox-launch-menu" tone="teal" label="Menu Bottom-Right (Retry)" onPress={() => spotlight.triggerTour('lab_floor_retry', { force: true, speaker: fighter })} />
          </View>
        </StudioPanel>

        <StudioPanel
          title={`CATALOG (${spotlight.persisted.seenIds.length}/${SPOTLIGHT_CATALOG.length} SEEN · ${spotlight.persisted.disabledAll ? 'MUTED' : 'ACTIVE'})`}
          style={st.card}
          titleStyle={st.mutedTitle}
        >
          {SPOTLIGHT_CATALOG.map(tour => {
            const seen = spotlight.persisted.seenIds.includes(tour.id);
            return (
              <View key={tour.id} style={st.catalogRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.catalogTitle} numberOfLines={1}>
                    {tour.label} ({tour.steps.length} step{tour.steps.length === 1 ? '' : 's'})
                  </Text>
                  <Text style={st.catalogSub}>{tour.id} · {tour.speakerPosition} · {tour.modes.join('+')}</Text>
                </View>
                <View style={[st.statusPill, seen && st.statusPillSeen]}>
                  <Text style={st.statusText}>{seen ? 'SEEN' : 'NEW'}</Text>
                </View>
              </View>
            );
          })}
        </StudioPanel>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  content: { padding: 14, gap: 12, paddingBottom: 36 },
  card: { borderRadius: 14, borderBottomWidth: 4, gap: 10 },
  mutedTitle: { color: '#6B655D' },
  sub: { fontSize: 13, fontWeight: '600', color: T.ink, lineHeight: 18 },
  sandboxGrid: { gap: 10, paddingVertical: 4 },
  mockShopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 30, borderRadius: 999, borderWidth: 2, borderColor: '#B91C1C', backgroundColor: '#FEE2E2', paddingHorizontal: 12 },
  mockShopText: { fontSize: 11.5, fontWeight: '900', color: '#7F1D1D' },
  mockMarkedCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, paddingHorizontal: 14, borderRadius: 12, borderWidth: 2.5, borderColor: '#DC2626', backgroundColor: T.white },
  mockRetryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, borderWidth: 2, borderBottomWidth: 4, borderColor: T.ink, backgroundColor: T.yellow },
  mockTargetText: { fontSize: 13.5, fontWeight: '900', color: T.ink },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catalogRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderTopWidth: 1, borderTopColor: '#E6E0D6' },
  catalogTitle: { flexShrink: 1, fontSize: 13, fontWeight: '800', color: T.ink },
  catalogSub: { fontSize: 11, fontWeight: '600', color: '#6B655D' },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: T.yellow, borderWidth: 1, borderColor: T.ink },
  statusPillSeen: { backgroundColor: '#D4F4EE', borderColor: T.teal },
  statusText: { fontSize: 10, fontWeight: '900', color: T.ink },
});
