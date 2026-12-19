/**
 * Quick In-Game Item Feedback Modal (opened by long-pressing any weapon,
 * evolution, passive, or fighter). Auto-freezes active fights via FeedbackContext.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { TactilePressable } from '@/adventure/components/ui';
import { sfx } from '@/audio';
import { COLORS, RADIUS } from '@/utils/colors';
import { getFeedbackCatalog, lookupFeedbackItem, relatedItemsForFeedbackTarget, type FeedbackCatalogItem } from '../catalog';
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

  const lastSnapshotRef = useRef<{
    request: ItemFeedbackTargetRequest;
    item: FeedbackCatalogItem;
    related: FeedbackCatalogItem[];
  } | null>(null);
  if (request && activeItem) {
    lastSnapshotRef.current = { request, item: activeItem, related: relatedItems };
  }

  const isOpen = Boolean(request && activeItem);
  const modal = useModalMotion(isOpen, { travelY: 18 });
  const shown = isOpen && request && activeItem
    ? { request, item: activeItem, related: relatedItems }
    : lastSnapshotRef.current;

  if (!modal.rendered || !shown) return null;

  const shownRequest = shown.request;
  const shownItem = shown.item;
  const shownRelated = shown.related;
  const existing = store.entriesByKey[feedbackItemKey(shownItem.targetType, shownItem.targetId)];
  const scope = SCOPE_META[shownItem.targetType];
  const fightLabel = shownRequest.fightContext
    ? shownRequest.fightContext.floor !== undefined
      ? `Fight paused · Floor ${shownRequest.fightContext.floor}`
      : shownRequest.fightContext.levelId ? `Fight paused · Level ${shownRequest.fightContext.levelId}` : 'Fight paused'
    : null;

  return (
    <MotionModal visible={modal.rendered} interactive={isOpen && !modal.closing} transparent onRequestClose={onClose} testID="item-feedback-modal">
      <View style={[st.overlay, { paddingTop: Math.max(16, insets.top + 8), paddingBottom: Math.max(16, insets.bottom + 8) }]} pointerEvents={modal.closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdrop, modal.backdropStyle]} />
        <Pressable testID="item-feedback-backdrop" style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close feedback modal" />
        <Animated.View style={[st.sheet, modal.panelStyle]}>
          <View style={st.header}>
            <View style={st.headerLeft}>
              <Icon name="delapouite/scroll-quill" size={18} color={COLORS.deepOnyx} noShadow />
              <Text style={st.headerTitle}>Quick Feedback</Text>
              <StatusPill testID="item-feedback-scope-badge" label={scope.badge} bg={COLORS.canvasWhite} border={scope.accent} text={scope.accent} />
              {fightLabel ? <StatusPill testID="item-feedback-paused-badge" label={fightLabel} bg="#FEF3C7" border="#D97706" text="#92400E" /> : null}
            </View>
            <TactilePressable testID="item-feedback-close" pressScale={0.93} translateY={1} hitSlop={0} accessibilityRole="button" accessibilityLabel="Close feedback" onPress={() => { sfx('click'); onClose(); }} style={st.closeBtn}>
              <Icon name="lorc/cross-mark" size={16} color={COLORS.slateCharcoal} noShadow />
            </TactilePressable>
          </View>

          {shownRelated.length > 1 ? (
            <PillStrip
              scrollStyle={st.switcherScroll}
              rowStyle={st.switcherRow}
              activePillStyle={st.switchActive}
              activeTextStyle={st.switchActiveText}
              items={shownRelated.map(rel => ({
                key: rel.key,
                testID: `item-feedback-switch-${rel.targetType}-${rel.targetId}`,
                active: rel.targetType === shownItem.targetType && rel.targetId === shownItem.targetId,
                badgeDot: Boolean(store.entriesByKey[rel.key]),
                label:
                  rel.targetType === 'weapon' ? 'Base Weapon'
                    : rel.targetType === 'fighter' ? 'Fighter'
                      : rel.targetType === 'evolution' && shownRequest.equippedEvolutionId === rel.targetId ? `★ ${rel.name}` : rel.name,
              }))}
              onSelect={key => {
                const rel = shownRelated.find(r => r.key === key);
                if (!rel || !request) return;
                sfx('click');
                setOverride({ forRequest: request, targetType: rel.targetType, targetId: rel.targetId });
              }}
            />
          ) : null}

          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={st.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <FeedbackItemCard item={shownItem} compact />
            <FeedbackComposer
              targetType={shownItem.targetType} targetId={shownItem.targetId}
              existing={existing} fightContext={shownRequest.fightContext}
              headerLabel={`${scope.prefix} · ${shownItem.name}`} headerAccent={scope.accent} compact
            />
            {onOpenDeck ? (
              <TactilePressable
                testID="item-feedback-open-deck" pressScale={0.98} translateY={1} hitSlop={0} accessibilityRole="button" style={st.deckLinkBtn}
                onPress={() => { sfx('click'); onClose(); onOpenDeck(shownItem.targetType, shownItem.targetId); }}
              >
                <Icon name="delapouite/notebook" size={14} color={COLORS.slateCharcoal} noShadow />
                <Text style={st.deckLinkText}>{`Browse all ${getFeedbackCatalog().length} items in Feedback Deck`}</Text>
              </TactilePressable>
            ) : null}
          </ScrollView>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14 },
  backdrop: { backgroundColor: 'rgba(18, 18, 18, 0.62)' },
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
