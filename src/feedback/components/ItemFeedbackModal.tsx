/**
 * Quick In-Game Item Feedback Modal (opened by long-pressing any weapon,
 * evolution, passive, or fighter anywhere in the game).
 *
 * Automatically freezes active fights via `FeedbackContext.isFeedbackOpen`,
 * lets you switch between a weapon and its 3 evolutions (or a fighter and its
 * 3 scaling passives) in 1 tap, and works completely offline.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { sfx } from '@/audio';
import { COLORS, RADIUS } from '@/utils/colors';
import {
  lookupFeedbackItem,
  relatedItemsForFeedbackTarget,
} from '../catalog';
import {
  feedbackItemKey,
  type FeedbackFightContext,
  type FeedbackTargetType,
} from '../protocol';
import { syncMyFeedbackFromServer, useFeedbackStore } from '../store';
import { FeedbackComposer } from './FeedbackComposer';
import { FeedbackItemCard } from './FeedbackItemCard';

export interface ItemFeedbackTargetRequest {
  targetType: FeedbackTargetType;
  targetId: string;
  /** Optional equipped evolution ID to highlight in the quick switcher */
  equippedEvolutionId?: string | null;
  /** Live fight context when opened mid-battle (also displays "Fight paused") */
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
  const [overrideTarget, setOverrideTarget] = useState<{
    forRequest: ItemFeedbackTargetRequest;
    targetType: FeedbackTargetType;
    targetId: string;
  } | null>(null);

  const selectedType: FeedbackTargetType =
    request && overrideTarget?.forRequest === request
      ? overrideTarget.targetType
      : (request?.targetType ?? 'weapon');
  const selectedId: string =
    request && overrideTarget?.forRequest === request
      ? overrideTarget.targetId
      : (request?.targetId ?? '');

  useEffect(() => {
    if (!request) return;
    void syncMyFeedbackFromServer();
  }, [request]);

  const relatedItems = useMemo(() => {
    if (!request) return [];
    return relatedItemsForFeedbackTarget(request.targetType, request.targetId);
  }, [request]);

  const activeItem = useMemo(
    () => (request ? lookupFeedbackItem(selectedType, selectedId) : undefined),
    [request, selectedType, selectedId],
  );

  // Defensive escape hatch: if rendered directly with an unknown target, close immediately instead of trapping caller state
  useEffect(() => {
    if (request && !activeItem) {
      onClose();
    }
  }, [request, activeItem, onClose]);

  if (!request || !activeItem) return null;

  const existing = store.entriesByKey[feedbackItemKey(activeItem.targetType, activeItem.targetId)];
  const scopeMeta: Record<FeedbackTargetType, { badge: string; header: string; accent: string }> = {
    weapon: { badge: 'Base Weapon', header: `BASE WEAPON FEEDBACK · ${activeItem.name}`, accent: COLORS.tealSurface },
    evolution: { badge: 'Evolution', header: `EVOLUTION FEEDBACK · ${activeItem.name}`, accent: '#6D28D9' },
    passive: { badge: 'Passive', header: `PASSIVE FEEDBACK · ${activeItem.name}`, accent: '#6D28D9' },
    fighter: { badge: 'Base Fighter', header: `BASE FIGHTER FEEDBACK · ${activeItem.name}`, accent: COLORS.tealSurface },
    weapon_fx: { badge: 'Weapon FX', header: `WEAPON FX FEEDBACK · ${activeItem.name}`, accent: '#D97706' },
    board_fx: { badge: 'Board FX', header: `BOARD FX FEEDBACK · ${activeItem.name}`, accent: '#DB2777' },
    weapon_sfx: { badge: 'Weapon SFX', header: `WEAPON SFX FEEDBACK · ${activeItem.name}`, accent: '#0F766E' },
    board_sfx: { badge: 'Board SFX', header: `BOARD SFX FEEDBACK · ${activeItem.name}`, accent: '#2563EB' },
  };
  const activeScope = scopeMeta[activeItem.targetType];
  const fightLabel = request.fightContext
    ? request.fightContext.floor !== undefined
      ? `Fight paused · Floor ${request.fightContext.floor}`
      : request.fightContext.levelId
        ? `Fight paused · Level ${request.fightContext.levelId}`
        : 'Fight paused'
    : null;

  return (
    <MotionModal
      visible
      interactive
      transparent
      onRequestClose={onClose}
      testID="item-feedback-modal"
    >
      <View style={[st.overlay, { paddingTop: Math.max(16, insets.top + 8), paddingBottom: Math.max(16, insets.bottom + 8) }]}>
        <Pressable
          testID="item-feedback-backdrop"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close feedback modal"
        />
        <View style={st.sheet}>
          {/* Header */}
          <View style={st.header}>
            <View style={st.headerLeft}>
              <Icon name="delapouite/scroll-quill" size={18} color={COLORS.deepOnyx} noShadow />
              <Text style={st.headerTitle}>Quick Feedback</Text>
              <View
                style={[st.scopeBadge, { borderColor: activeScope.accent }]}
                testID="item-feedback-scope-badge"
              >
                <Text style={[st.scopeBadgeText, { color: activeScope.accent }]}>
                  {activeScope.badge}
                </Text>
              </View>
              {fightLabel ? (
                <View style={st.pausedBadge} testID="item-feedback-paused-badge">
                  <Text style={st.pausedBadgeText}>{fightLabel}</Text>
                </View>
              ) : null}
            </View>
            <TouchableOpacity
              testID="item-feedback-close"
              accessibilityRole="button"
              accessibilityLabel="Close feedback"
              onPress={() => {
                sfx('click');
                onClose();
              }}
              style={st.closeBtn}
            >
              <Icon name="lorc/cross-mark" size={16} color={COLORS.slateCharcoal} noShadow />
            </TouchableOpacity>
          </View>

          {/* Switch between Base Weapon + 3 Evolutions (or Fighter + 3 Passives) in 1 tap */}
          {relatedItems.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={st.switcherRow}
              style={st.switcherScroll}
            >
              {relatedItems.map(rel => {
                const isSelected =
                  rel.targetType === activeItem.targetType && rel.targetId === activeItem.targetId;
                const isEquipped =
                  rel.targetType === 'evolution' && request.equippedEvolutionId === rel.targetId;
                const hasNote = Boolean(store.entriesByKey[rel.key]);
                return (
                  <TouchableOpacity
                    key={rel.key}
                    testID={`item-feedback-switch-${rel.targetType}-${rel.targetId}`}
                    onPress={() => {
                      sfx('click');
                      setOverrideTarget({
                        forRequest: request,
                        targetType: rel.targetType,
                        targetId: rel.targetId,
                      });
                    }}
                    activeOpacity={0.8}
                    style={[st.switchPill, isSelected && st.switchPillActive]}
                  >
                    <Text
                      style={[st.switchPillText, isSelected && st.switchPillTextActive]}
                      numberOfLines={1}
                    >
                      {rel.targetType === 'weapon'
                        ? 'Base Weapon'
                        : rel.targetType === 'fighter'
                          ? 'Fighter'
                          : isEquipped
                            ? `★ ${rel.name}`
                            : rel.name}
                    </Text>
                    {hasNote ? <View style={st.reviewedDot} /> : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : null}

          <ScrollView
            style={st.scroll}
            contentContainerStyle={st.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <FeedbackItemCard item={activeItem} compact />

            <FeedbackComposer
              targetType={activeItem.targetType}
              targetId={activeItem.targetId}
              existing={existing}
              fightContext={request.fightContext}
              headerLabel={activeScope.header}
              headerAccent={activeScope.accent}
              compact
            />

            {onOpenDeck ? (
              <TouchableOpacity
                testID="item-feedback-open-deck"
                accessibilityRole="button"
                onPress={() => {
                  sfx('click');
                  onClose();
                  onOpenDeck(activeItem.targetType, activeItem.targetId);
                }}
                style={st.deckLinkBtn}
              >
                <Icon name="delapouite/notebook" size={14} color={COLORS.slateCharcoal} noShadow />
                <Text style={st.deckLinkText}>Browse all 296 items in Feedback Deck</Text>
              </TouchableOpacity>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(18, 18, 18, 0.62)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  sheet: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '92%',
    backgroundColor: COLORS.paperBeige,
    borderRadius: RADIUS.sheet,
    borderWidth: 2.5,
    borderColor: COLORS.deepOnyx,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 2,
    borderColor: COLORS.slateCharcoal,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    flexWrap: 'wrap',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.deepOnyx,
  },
  scopeBadge: {
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  scopeBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  pausedBadge: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#D97706',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  pausedBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#92400E',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.paperBeige,
    borderWidth: 1.5,
    borderColor: COLORS.slateCharcoal,
  },
  switcherScroll: {
    maxHeight: 46,
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 1.5,
    borderColor: '#DDD5CB',
  },
  switcherRow: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    gap: 6,
    alignItems: 'center',
  },
  switchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#CFC6BC',
    backgroundColor: COLORS.canvasWhite,
  },
  switchPillActive: {
    backgroundColor: COLORS.actionYellow,
    borderColor: COLORS.deepOnyx,
  },
  switchPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.slateCharcoal,
    flexShrink: 1,
  },
  switchPillTextActive: {
    color: COLORS.deepOnyx,
    fontWeight: '900',
  },
  reviewedDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.tealSurface,
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    padding: 12,
    gap: 10,
  },
  deckLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderColor: '#C5BCB2',
    backgroundColor: COLORS.ivoryCard,
  },
  deckLinkText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.slateCharcoal,
  },
});
