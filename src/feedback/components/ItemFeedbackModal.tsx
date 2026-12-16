/**
 * Quick In-Game Item Feedback Modal (opened by long-pressing any weapon,
 * evolution, passive, or fighter). Auto-freezes active fights via FeedbackContext.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { sfx } from '@/audio';
import { COLORS, RADIUS } from '@/utils/colors';
import { getFeedbackCatalog, lookupFeedbackItem, relatedItemsForFeedbackTarget } from '../catalog';
import { feedbackItemKey, type FeedbackFightContext, type FeedbackTargetType } from '../protocol';
import { syncMyFeedbackFromServer, useFeedbackStore } from '../store';
import { FeedbackComposer } from './FeedbackComposer';
import { FeedbackItemCard } from './FeedbackItemCard';
import { fbSt, PillStrip, SCOPE_META, StatusPill } from './feedbackUi';

export interface ItemFeedbackTargetRequest {
  targetType: FeedbackTargetType;
  targetId: string;
  equippedEvolutionId?: string | null;
  fightContext?: FeedbackFightContext;
}

interface Props {
  request: ItemFeedbackTargetRequest | null;
  onClose: () => void;
  onOpenDeck?: (initialType?: FeedbackTargetType, initialId?: string) => void;
}

export const ItemFeedbackModal: React.FC<Props> = ({ request, onClose, onOpenDeck }) => {
  const insets = useSafeAreaInsets();
  const store = useFeedbackStore();
  const [override, setOverride] = useState<{
    forRequest: ItemFeedbackTargetRequest; targetType: FeedbackTargetType; targetId: string;
  } | null>(null);

  const selectedType = request && override?.forRequest === request ? override.targetType : (request?.targetType ?? 'weapon');
  const selectedId = request && override?.forRequest === request ? override.targetId : (request?.targetId ?? '');

  useEffect(() => { if (request) void syncMyFeedbackFromServer(); }, [request]);

  const relatedItems = useMemo(
    () => (request ? relatedItemsForFeedbackTarget(request.targetType, request.targetId) : []),
    [request],
  );
  const activeItem = useMemo(
    () => (request ? lookupFeedbackItem(selectedType, selectedId) : undefined),
    [request, selectedType, selectedId],
  );

  useEffect(() => { if (request && !activeItem) onClose(); }, [request, activeItem, onClose]);

  if (!request || !activeItem) return null;

  const existing = store.entriesByKey[feedbackItemKey(activeItem.targetType, activeItem.targetId)];
  const scope = SCOPE_META[activeItem.targetType];
  const fightLabel = request.fightContext
    ? request.fightContext.floor !== undefined
      ? `Fight paused · Floor ${request.fightContext.floor}`
      : request.fightContext.levelId ? `Fight paused · Level ${request.fightContext.levelId}` : 'Fight paused'
    : null;

  return (
    <MotionModal visible interactive transparent onRequestClose={onClose} testID="item-feedback-modal">
      <View style={[st.overlay, { paddingTop: Math.max(16, insets.top + 8), paddingBottom: Math.max(16, insets.bottom + 8) }]}>
        <Pressable testID="item-feedback-backdrop" style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close feedback modal" />
        <View style={st.sheet}>
          <View style={st.header}>
            <View style={st.headerLeft}>
              <Icon name="delapouite/scroll-quill" size={18} color={COLORS.deepOnyx} noShadow />
              <Text style={st.headerTitle}>Quick Feedback</Text>
              <StatusPill testID="item-feedback-scope-badge" label={scope.badge} bg={COLORS.canvasWhite} border={scope.accent} text={scope.accent} />
              {fightLabel ? <StatusPill testID="item-feedback-paused-badge" label={fightLabel} bg="#FEF3C7" border="#D97706" text="#92400E" /> : null}
            </View>
            <TouchableOpacity testID="item-feedback-close" accessibilityRole="button" accessibilityLabel="Close feedback" onPress={() => { sfx('click'); onClose(); }} style={st.closeBtn}>
              <Icon name="lorc/cross-mark" size={16} color={COLORS.slateCharcoal} noShadow />
            </TouchableOpacity>
          </View>

          {relatedItems.length > 1 ? (
            <PillStrip
              scrollStyle={st.switcherScroll}
              rowStyle={st.switcherRow}
              activePillStyle={st.switchActive}
              activeTextStyle={st.switchActiveText}
              items={relatedItems.map(rel => ({
                key: rel.key,
                testID: `item-feedback-switch-${rel.targetType}-${rel.targetId}`,
                active: rel.targetType === activeItem.targetType && rel.targetId === activeItem.targetId,
                badgeDot: Boolean(store.entriesByKey[rel.key]),
                label:
                  rel.targetType === 'weapon' ? 'Base Weapon'
                    : rel.targetType === 'fighter' ? 'Fighter'
                      : rel.targetType === 'evolution' && request.equippedEvolutionId === rel.targetId ? `★ ${rel.name}` : rel.name,
              }))}
              onSelect={key => {
                const rel = relatedItems.find(r => r.key === key);
                if (!rel) return;
                sfx('click');
                setOverride({ forRequest: request, targetType: rel.targetType, targetId: rel.targetId });
              }}
            />
          ) : null}

          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={st.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <FeedbackItemCard item={activeItem} compact />
            <FeedbackComposer
              targetType={activeItem.targetType} targetId={activeItem.targetId}
              existing={existing} fightContext={request.fightContext}
              headerLabel={`${scope.prefix} · ${activeItem.name}`} headerAccent={scope.accent} compact
            />
            {onOpenDeck ? (
              <TouchableOpacity
                testID="item-feedback-open-deck" accessibilityRole="button" style={st.deckLinkBtn}
                onPress={() => { sfx('click'); onClose(); onOpenDeck(activeItem.targetType, activeItem.targetId); }}
              >
                <Icon name="delapouite/notebook" size={14} color={COLORS.slateCharcoal} noShadow />
                <Text style={st.deckLinkText}>{`Browse all ${getFeedbackCatalog().length} items in Feedback Deck`}</Text>
              </TouchableOpacity>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(18, 18, 18, 0.62)', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14 },
  sheet: { width: '100%', maxWidth: 460, maxHeight: '92%', backgroundColor: COLORS.paperBeige, borderRadius: RADIUS.sheet, borderWidth: 2.5, borderColor: COLORS.deepOnyx, overflow: 'hidden' },
  header: { ...fbSt.rowBetween, paddingHorizontal: 14, paddingVertical: 11, backgroundColor: COLORS.ivoryCard, borderBottomWidth: 2, borderColor: COLORS.slateCharcoal },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, flexWrap: 'wrap' },
  headerTitle: { fontSize: 16, fontWeight: '900', color: COLORS.deepOnyx },
  closeBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.paperBeige, borderWidth: 1.5, borderColor: COLORS.slateCharcoal },
  switcherScroll: { maxHeight: 46, backgroundColor: COLORS.ivoryCard, borderBottomWidth: 1.5, borderColor: '#DDD5CB' },
  switcherRow: { paddingHorizontal: 12, paddingVertical: 7 },
  switchActive: { backgroundColor: COLORS.actionYellow, borderColor: COLORS.deepOnyx },
  switchActiveText: { color: COLORS.deepOnyx, fontWeight: '900' },
  scrollContent: { padding: 12, gap: 10 },
  deckLinkBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: '#C5BCB2', backgroundColor: COLORS.ivoryCard },
  deckLinkText: { fontSize: 12.5, fontWeight: '700', color: COLORS.slateCharcoal },
});
