/**
 * Shared one-thumb Feedback Composer used by both the in-game Quick Feedback
 * Modal and the full Settings -> Feedback Review Deck.
 */
import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { sfx } from '@/audio';
import { COLORS, RADIUS } from '@/utils/colors';
import {
  FEEDBACK_MAX_NOTE_LENGTH,
  FEEDBACK_TAGS,
  type FeedbackFightContext,
  type FeedbackTagId,
  type FeedbackTargetType,
  type FeedbackVerdict,
  type ItemFeedbackEntry,
} from '../protocol';
import { clearItemFeedback, saveItemFeedback } from '../store';

interface VerdictOption {
  id: FeedbackVerdict;
  label: string;
  icon: IconName;
  activeBg: string;
  activeBorder: string;
  activeText: string;
  iconColor: string;
}

const VERDICT_OPTIONS: readonly VerdictOption[] = [
  {
    id: 'love',
    label: 'Love it',
    icon: 'delapouite/thumb-up',
    activeBg: '#CCFBF1',
    activeBorder: COLORS.tealSurface,
    activeText: '#0F766E',
    iconColor: '#0F766E',
  },
  {
    id: 'ok',
    label: 'Fine',
    icon: 'lorc/checked-shield',
    activeBg: '#E0F2FE',
    activeBorder: '#0369A1',
    activeText: '#0369A1',
    iconColor: '#0369A1',
  },
  {
    id: 'needs_work',
    label: 'Needs work',
    icon: 'delapouite/thumb-down',
    activeBg: '#FEF3C7',
    activeBorder: '#B45309',
    activeText: '#92400E',
    iconColor: '#B45309',
  },
  {
    id: 'delete',
    label: 'Cut / Delete',
    icon: 'lorc/cross-mark',
    activeBg: '#FEE2E2',
    activeBorder: COLORS.redSurface,
    activeText: '#B91C1C',
    iconColor: COLORS.redSurface,
  },
];

const ISSUE_TAGS = FEEDBACK_TAGS.filter(t => t.group !== 'love');
const LOVE_TAGS = FEEDBACK_TAGS.filter(t => t.group === 'love');

export interface FeedbackComposerProps {
  targetType: FeedbackTargetType;
  targetId: string;
  existing?: ItemFeedbackEntry;
  fightContext?: FeedbackFightContext;
  /** Optional explicit scope header (e.g. "BASE WEAPON FEEDBACK" or "EVOLUTION 1 OF 3 FEEDBACK") */
  headerLabel?: string;
  /** Optional accent color for the header label & border */
  headerAccent?: string;
  /** Optional "Save & Next" action shown in single-item Deck mode for rapid reviewing */
  onSaveAndNext?: () => void;
  /** Called right after saving (e.g. to close modal or show toast) */
  onSaved?: (entry: ItemFeedbackEntry) => void;
  /** Compact spacing for the in-game quick modal or multi-section pages */
  compact?: boolean;
}

export const FeedbackComposer: React.FC<FeedbackComposerProps> = ({
  targetType,
  targetId,
  existing,
  fightContext,
  headerLabel,
  headerAccent,
  onSaveAndNext,
  onSaved,
  compact = false,
}) => {
  const [verdict, setVerdict] = useState<FeedbackVerdict | null>(existing?.verdict ?? null);
  const [tags, setTags] = useState<FeedbackTagId[]>(existing?.tags ?? []);
  const [note, setNote] = useState<string>(existing?.note ?? '');
  const [justSaved, setJustSaved] = useState(false);

  // Reset local draft whenever switching to a different item (or fresh server update)
  useEffect(() => {
    setVerdict(existing?.verdict ?? null);
    setTags(existing?.tags ?? []);
    setNote(existing?.note ?? '');
    setJustSaved(false);
  }, [targetType, targetId, existing?.updatedAt, existing?.verdict, existing?.tags, existing?.note]);

  const toggleTag = (tagId: FeedbackTagId) => {
    sfx('click');
    setJustSaved(false);
    setTags(prev => (prev.includes(tagId) ? prev.filter(t => t !== tagId) : [...prev, tagId]));
  };

  const selectVerdict = (v: FeedbackVerdict) => {
    sfx('click');
    setJustSaved(false);
    setVerdict(v);
  };

  const canSave = verdict !== null || tags.length > 0 || note.trim().length > 0;

  const commit = (advance: boolean) => {
    if (!canSave) return;
    const inferredVerdict: FeedbackVerdict =
      verdict ??
      (tags.some(t => LOVE_TAGS.some(l => l.id === t)) && !tags.some(t => ISSUE_TAGS.some(i => i.id === t))
        ? 'love'
        : 'needs_work');

    const saved = saveItemFeedback({
      targetType,
      targetId,
      verdict: inferredVerdict,
      tags,
      note,
      fightContext,
    });
    sfx('confirm');
    setVerdict(saved.verdict);
    setJustSaved(true);
    onSaved?.(saved);
    if (advance && onSaveAndNext) {
      onSaveAndNext();
    }
  };

  const handleClear = () => {
    sfx('click');
    clearItemFeedback(targetType, targetId);
    setVerdict(null);
    setTags([]);
    setNote('');
    setJustSaved(false);
  };

  const savedVerdictMeta = existing
    ? VERDICT_OPTIONS.find(v => v.id === existing.verdict)
    : undefined;

  return (
    <View
      style={[
        st.wrap,
        compact && st.wrapCompact,
        headerAccent ? { borderColor: headerAccent } : null,
      ]}
      testID={`feedback-composer-${targetType}-${targetId}`}
    >
      {headerLabel ? (
        <View style={st.composerHeader}>
          <Text
            style={[
              st.composerHeaderLabel,
              headerAccent ? { color: headerAccent } : null,
            ]}
            numberOfLines={1}
          >
            {headerLabel}
          </Text>
          {existing && savedVerdictMeta ? (
            <View
              style={[
                st.savedStatusPill,
                {
                  backgroundColor: savedVerdictMeta.activeBg,
                  borderColor: savedVerdictMeta.activeBorder,
                },
              ]}
              testID={`feedback-saved-badge-${targetType}-${targetId}`}
            >
              <Text
                style={[st.savedStatusText, { color: savedVerdictMeta.activeText }]}
                numberOfLines={1}
              >
                ✓ {savedVerdictMeta.label}
              </Text>
            </View>
          ) : (
            <Text style={st.unratedStatusText}>Not rated yet</Text>
          )}
        </View>
      ) : null}

      {existing?.status === 'addressed' && (
        <View style={st.addressedBanner} testID="feedback-addressed-banner">
          <View style={st.addressedHeader}>
            <Icon name="lorc/checked-shield" size={14} color={COLORS.tealSurface} noShadow />
            <Text style={st.addressedTitle}>
              {existing.resolvedInVersion
                ? `Updated in v${existing.resolvedInVersion} — Re-check!`
                : 'Updated — Ready to re-check!'}
            </Text>
          </View>
          {existing.agentReply ? (
            <Text style={st.addressedReply}>{existing.agentReply}</Text>
          ) : null}
        </View>
      )}

      {/* 1-Tap Verdict Buttons */}
      <Text style={st.sectionLabel}>VERDICT</Text>
      <View style={st.verdictRow}>
        {VERDICT_OPTIONS.map(opt => {
          const active = verdict === opt.id;
          return (
            <TouchableOpacity
              key={opt.id}
              testID={`feedback-verdict-${opt.id}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => selectVerdict(opt.id)}
              activeOpacity={0.8}
              style={[
                st.verdictBtn,
                active && {
                  backgroundColor: opt.activeBg,
                  borderColor: opt.activeBorder,
                },
              ]}
            >
              <Icon
                name={opt.icon}
                size={16}
                color={active ? opt.iconColor : COLORS.slateCharcoal}
                noShadow
              />
              <Text
                style={[
                  st.verdictText,
                  active && { color: opt.activeText, fontWeight: '800' },
                ]}
                numberOfLines={1}
              >
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Common Feedback Tag Chips */}
      <Text style={st.sectionLabel}>QUICK TAGS (OPTIONAL)</Text>
      <View style={st.chipGrid}>
        {ISSUE_TAGS.map(tag => {
          const active = tags.includes(tag.id);
          return (
            <TouchableOpacity
              key={tag.id}
              testID={`feedback-tag-${tag.id}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => toggleTag(tag.id)}
              activeOpacity={0.8}
              style={[st.chip, active && st.chipIssueActive]}
            >
              <Text style={[st.chipText, active && st.chipIssueActiveText]}>
                {tag.shortLabel}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={[st.sectionLabel, { marginTop: 4 }]}>WHAT&apos;S WORKING</Text>
      <View style={st.chipGrid}>
        {LOVE_TAGS.map(tag => {
          const active = tags.includes(tag.id);
          return (
            <TouchableOpacity
              key={tag.id}
              testID={`feedback-tag-${tag.id}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => toggleTag(tag.id)}
              activeOpacity={0.8}
              style={[st.chip, st.chipLove, active && st.chipLoveActive]}
            >
              <Text style={[st.chipText, active && st.chipLoveActiveText]}>
                {tag.shortLabel}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Free-Form Note Box (works seamlessly with iOS/Android voice dictation) */}
      <Text style={[st.sectionLabel, { marginTop: 4 }]}>YOUR NOTE</Text>
      <TextInput
        testID="feedback-note-input"
        value={note}
        onChangeText={val => {
          setJustSaved(false);
          setNote(val);
        }}
        placeholder="Type or voice-dictate what you like, dislike, or want changed..."
        placeholderTextColor="#8B8177"
        multiline
        maxLength={FEEDBACK_MAX_NOTE_LENGTH}
        textAlignVertical="top"
        style={[st.noteInput, compact && st.noteInputCompact]}
      />

      {/* Action Buttons */}
      <View style={st.actionsRow}>
        {existing ? (
          <TouchableOpacity
            testID="feedback-clear-btn"
            accessibilityRole="button"
            onPress={handleClear}
            activeOpacity={0.8}
            style={st.clearBtn}
          >
            <Text style={st.clearBtnText}>Clear</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          testID="feedback-save-btn"
          accessibilityRole="button"
          disabled={!canSave}
          onPress={() => commit(false)}
          activeOpacity={0.85}
          style={[
            st.saveBtn,
            onSaveAndNext && st.saveBtnSecondary,
            !canSave && st.btnDisabled,
          ]}
        >
          <Text style={[st.saveBtnText, onSaveAndNext && st.saveBtnSecondaryText]}>
            {justSaved ? 'Saved ✓' : 'Save'}
          </Text>
        </TouchableOpacity>

        {onSaveAndNext ? (
          <TouchableOpacity
            testID="feedback-save-next-btn"
            accessibilityRole="button"
            disabled={!canSave}
            onPress={() => commit(true)}
            activeOpacity={0.85}
            style={[st.saveNextBtn, !canSave && st.btnDisabled]}
          >
            <Text style={st.saveBtnText}>Save &amp; Next →</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  wrap: {
    gap: 8,
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderColor: COLORS.slateCharcoal,
    padding: 12,
  },
  wrapCompact: {
    padding: 10,
    gap: 6,
  },
  composerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderColor: '#E5DDD3',
  },
  composerHeaderLabel: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: COLORS.slateCharcoal,
    flexShrink: 1,
  },
  savedStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  savedStatusText: {
    fontSize: 10.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  unratedStatusText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#8B8177',
  },
  addressedBanner: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1.5,
    borderColor: COLORS.tealSurface,
    borderRadius: 10,
    padding: 9,
    gap: 4,
  },
  addressedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  addressedTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.tealSurface,
  },
  addressedReply: {
    fontSize: 12.5,
    color: COLORS.slateCharcoal,
    lineHeight: 17,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    color: '#6E6257',
  },
  verdictRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  verdictBtn: {
    flexGrow: 1,
    flexBasis: '22%',
    minWidth: 74,
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#D6CEC4',
    backgroundColor: COLORS.canvasWhite,
  },
  verdictText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.slateCharcoal,
    flexShrink: 1,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#D6CEC4',
    backgroundColor: COLORS.canvasWhite,
  },
  chipLove: {
    borderColor: '#BFDCD7',
  },
  chipIssueActive: {
    backgroundColor: '#FEF3C7',
    borderColor: '#B45309',
  },
  chipIssueActiveText: {
    color: '#92400E',
    fontWeight: '800',
  },
  chipLoveActive: {
    backgroundColor: '#CCFBF1',
    borderColor: COLORS.tealSurface,
  },
  chipLoveActiveText: {
    color: '#0F766E',
    fontWeight: '800',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.slateCharcoal,
  },
  noteInput: {
    minHeight: 74,
    maxHeight: 140,
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 2,
    borderColor: '#D6CEC4',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: COLORS.slateCharcoal,
  },
  noteInputCompact: {
    minHeight: 60,
    maxHeight: 110,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  clearBtn: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: RADIUS.button,
    borderWidth: 2,
    borderColor: '#D6CEC4',
    backgroundColor: COLORS.canvasWhite,
  },
  clearBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#6E6257',
  },
  saveBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: RADIUS.button,
    borderWidth: 2,
    borderColor: COLORS.deepOnyx,
    backgroundColor: COLORS.actionYellow,
  },
  saveBtnSecondary: {
    flex: 0.7,
    backgroundColor: COLORS.canvasWhite,
    borderColor: COLORS.slateCharcoal,
  },
  saveNextBtn: {
    flex: 1.3,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: RADIUS.button,
    borderWidth: 2,
    borderColor: COLORS.deepOnyx,
    backgroundColor: COLORS.actionYellow,
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.deepOnyx,
  },
  saveBtnSecondaryText: {
    color: COLORS.slateCharcoal,
  },
  btnDisabled: {
    opacity: 0.45,
  },
});
