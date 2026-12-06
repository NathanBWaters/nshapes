/**
 * Shared one-thumb Feedback Composer used by both the in-game Quick Feedback
 * Modal and the full Settings -> Feedback Review Deck.
 */
import React, { useEffect, useRef, useState } from 'react';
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
  FEEDBACK_TAG_BY_ID,
  FEEDBACK_TAGS,
  isFxFeedbackTargetType,
  isSfxFeedbackTargetType,
  type FeedbackFightContext,
  type FeedbackLedgerEntry,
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

const ITEM_ISSUE_TAGS = FEEDBACK_TAGS.filter(t => t.scope === 'item' && t.group !== 'love');
const ITEM_LOVE_TAGS = FEEDBACK_TAGS.filter(t => t.scope === 'item' && t.group === 'love');
const FX_ISSUE_TAGS = FEEDBACK_TAGS.filter(t => t.scope === 'fx' && t.group === 'fx_issue');
const FX_LOVE_TAGS = FEEDBACK_TAGS.filter(t => t.scope === 'fx' && t.group === 'fx_love');
const SFX_ISSUE_TAGS = FEEDBACK_TAGS.filter(t => t.scope === 'sfx' && t.group === 'sfx_issue');
const SFX_LOVE_TAGS = FEEDBACK_TAGS.filter(t => t.scope === 'sfx' && t.group === 'sfx_love');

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
  const isAddressed = existing?.status === 'addressed';
  const isFxTarget = isFxFeedbackTargetType(targetType);
  const isSfxTarget = isSfxFeedbackTargetType(targetType);
  const issueTags = isSfxTarget ? SFX_ISSUE_TAGS : isFxTarget ? FX_ISSUE_TAGS : ITEM_ISSUE_TAGS;
  const loveTags = isSfxTarget ? SFX_LOVE_TAGS : isFxTarget ? FX_LOVE_TAGS : ITEM_LOVE_TAGS;

  // When an item has been addressed, the resolved feedback moves into the Change Ledger above
  // and the composer starts fresh so you can leave follow-up notes on the updated item!
  const [verdict, setVerdict] = useState<FeedbackVerdict | null>(
    isAddressed ? null : (existing?.verdict ?? null),
  );
  const [tags, setTags] = useState<FeedbackTagId[]>(isAddressed ? [] : (existing?.tags ?? []));
  const [note, setNote] = useState<string>(isAddressed ? '' : (existing?.note ?? ''));
  const [justSaved, setJustSaved] = useState(false);

  const itemKey = `${targetType}:${targetId}`;
  const prevItemKeyRef = useRef(itemKey);
  const prevStatusRef = useRef(existing?.status);
  const isDirtyRef = useRef(false);
  const lastSavedUpdatedAtRef = useRef<number | null>(null);
  const existingTagsKey = existing?.tags ? existing.tags.join(',') : '';

  // Reset local draft when switching items, when resolved on server, or when clean and synced externally
  useEffect(() => {
    const itemChanged = prevItemKeyRef.current !== itemKey;
    const statusChangedToAddressed =
      existing?.status === 'addressed' && prevStatusRef.current !== 'addressed';
    prevItemKeyRef.current = itemKey;
    prevStatusRef.current = existing?.status;

    if (itemChanged) {
      const addressed = existing?.status === 'addressed';
      isDirtyRef.current = false;
      lastSavedUpdatedAtRef.current = null;
      setVerdict(addressed ? null : (existing?.verdict ?? null));
      setTags(addressed ? [] : (existing?.tags ?? []));
      setNote(addressed ? '' : (existing?.note ?? ''));
      setJustSaved(false);
      return;
    }

    // Preserve the "Saved ✓" badge right after this composer saved locally
    if (
      lastSavedUpdatedAtRef.current !== null &&
      existing?.updatedAt === lastSavedUpdatedAtRef.current
    ) {
      return;
    }

    if (statusChangedToAddressed) {
      isDirtyRef.current = false;
      lastSavedUpdatedAtRef.current = null;
      setVerdict(null);
      setTags([]);
      setNote('');
      setJustSaved(false);
      return;
    }

    // Never wipe an in-progress user draft when a background server sync resolves
    if (isDirtyRef.current) return;

    const addressed = existing?.status === 'addressed';
    setVerdict(addressed ? null : (existing?.verdict ?? null));
    setTags(addressed ? [] : (existing?.tags ?? []));
    setNote(addressed ? '' : (existing?.note ?? ''));
  }, [
    itemKey,
    existing?.status,
    existing?.updatedAt,
    existing?.verdict,
    existingTagsKey,
    existing?.note,
    existing?.tags,
  ]);

  const toggleTag = (tagId: FeedbackTagId) => {
    sfx('click');
    isDirtyRef.current = true;
    lastSavedUpdatedAtRef.current = null;
    setJustSaved(false);
    setTags(prev => (prev.includes(tagId) ? prev.filter(t => t !== tagId) : [...prev, tagId]));
  };

  const selectVerdict = (v: FeedbackVerdict) => {
    sfx('click');
    isDirtyRef.current = true;
    lastSavedUpdatedAtRef.current = null;
    setJustSaved(false);
    setVerdict(v);
  };

  const canSave = verdict !== null || tags.length > 0 || note.trim().length > 0;

  const commit = (advance: boolean) => {
    if (!canSave) return;
    const inferredVerdict: FeedbackVerdict =
      verdict ??
      (tags.some(t => loveTags.some(l => l.id === t)) && !tags.some(t => issueTags.some(i => i.id === t))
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
    isDirtyRef.current = false;
    lastSavedUpdatedAtRef.current = saved.updatedAt;
    setVerdict(saved.verdict);
    setJustSaved(true);
    onSaved?.(saved);
    if (advance && onSaveAndNext) {
      onSaveAndNext();
    }
  };

  const handleClear = () => {
    sfx('click');
    isDirtyRef.current = false;
    lastSavedUpdatedAtRef.current = null;
    clearItemFeedback(targetType, targetId);
    setVerdict(null);
    setTags([]);
    setNote('');
    setJustSaved(false);
  };

  const savedVerdictMeta = existing
    ? VERDICT_OPTIONS.find(v => v.id === existing.verdict)
    : undefined;

  const ledgerEntries: FeedbackLedgerEntry[] = existing?.history && existing.history.length > 0
    ? existing.history
    : isAddressed && existing
      ? [
          {
            id: `addressed:${existing.id}`,
            round: 1,
            verdict: existing.verdict,
            tags: existing.tags,
            note: existing.note,
            copySnapshot: existing.copySnapshot,
            appVersion: existing.appVersion,
            balanceEra: existing.balanceEra,
            submittedAt: existing.updatedAt,
            agentReply: existing.agentReply ?? '',
            resolvedInVersion: existing.resolvedInVersion ?? '',
            resolvedAt: existing.updatedAt,
          },
        ]
      : [];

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
          {isAddressed ? (
            <View
              style={st.addressedHeaderPill}
              testID={`feedback-saved-badge-${targetType}-${targetId}`}
            >
              <Text style={st.addressedHeaderPillText} numberOfLines={1}>
                ✓ Fixed{existing?.resolvedInVersion ? ` v${existing.resolvedInVersion}` : ''}
              </Text>
            </View>
          ) : existing && savedVerdictMeta ? (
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

      {/* Active / Saved Song Context Strip (tracks exactly which song Sound FX feedback refers to) */}
      {(fightContext?.songTitle || existing?.fightContext?.songTitle) ? (
        <View style={st.songContextBar} testID="feedback-song-context-badge">
          <Icon name="delapouite/sound-on" size={13} color="#0F766E" noShadow />
          <Text style={st.songContextText} numberOfLines={2}>
            {fightContext?.songTitle ? (
              <>
                <Text style={st.songContextBold}>Tagging song: </Text>
                {fightContext.songTitle}
                {fightContext.musicPlaying ? ' · Music ON' : ' · Music OFF'}
                {fightContext.sfxMode ? ` · ${fightContext.sfxMode}` : ''}
              </>
            ) : null}
            {existing?.fightContext?.songTitle &&
            existing.fightContext.songTitle !== fightContext?.songTitle ? (
              <>
                {fightContext?.songTitle ? '  (Saved w/ ' : 'Saved with song: '}
                {existing.fightContext.songTitle}
                {fightContext?.songTitle ? ')' : ''}
              </>
            ) : null}
          </Text>
        </View>
      ) : null}

      {/* Change Ledger: Permanent chronological log of past feedback & AI change notes */}
      {ledgerEntries.length > 0 && (
        <View style={st.ledgerBox} testID="feedback-change-ledger">
          <View style={st.ledgerTopRow}>
            <Icon name="lorc/checked-shield" size={14} color={COLORS.tealSurface} noShadow />
            <Text style={st.ledgerHeading} numberOfLines={1}>
              CHANGE LEDGER ({ledgerEntries.length} {ledgerEntries.length === 1 ? 'ROUND' : 'ROUNDS'})
            </Text>
          </View>
          {ledgerEntries.map(round => {
            const roundVerdict = VERDICT_OPTIONS.find(v => v.id === round.verdict);
            return (
              <View
                key={round.id}
                style={st.ledgerRoundCard}
                testID={`feedback-ledger-round-${round.round}`}
              >
                <View style={st.ledgerRoundHead}>
                  <Text style={st.ledgerRoundLabel} numberOfLines={1}>
                    Round {round.round}
                    {round.appVersion ? ` · v${round.appVersion}` : ''}
                  </Text>
                  <View style={st.ledgerRoundPills}>
                    {roundVerdict ? (
                      <View
                        style={[
                          st.ledgerMicroPill,
                          { backgroundColor: roundVerdict.activeBg, borderColor: roundVerdict.activeBorder },
                        ]}
                      >
                        <Text style={[st.ledgerMicroText, { color: roundVerdict.activeText }]}>
                          {roundVerdict.label}
                        </Text>
                      </View>
                    ) : null}
                    {round.resolvedInVersion ? (
                      <View style={st.ledgerVersionPill}>
                        <Text style={st.ledgerVersionText}>Fixed v{round.resolvedInVersion}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                {round.tags.length > 0 ? (
                  <Text style={st.ledgerTagsLine}>
                    Tags: {round.tags.map(t => FEEDBACK_TAG_BY_ID[t]?.shortLabel ?? t).join(' · ')}
                  </Text>
                ) : null}

                {round.note ? (
                  <Text style={st.ledgerOldNote}>
                    <Text style={st.ledgerFieldBold}>Your note: </Text>
                    &ldquo;{round.note}&rdquo;
                  </Text>
                ) : null}

                <View style={st.ledgerAiBox}>
                  <Text style={st.ledgerAiText}>
                    <Text style={st.ledgerAiBold}>AI changes: </Text>
                    {round.agentReply || 'Marked addressed.'}
                  </Text>
                </View>
              </View>
            );
          })}
          {isAddressed ? (
            <Text style={st.ledgerFollowupPrompt} testID="feedback-addressed-banner">
              Updated — leave fresh notes below on how the new version feels!
            </Text>
          ) : null}
        </View>
      )}

      {/* 1-Tap Verdict Buttons */}
      <Text style={st.sectionLabel}>
        {isAddressed ? 'NEW FEEDBACK ON UPDATED ITEM' : 'VERDICT'}
      </Text>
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
      <Text style={st.sectionLabel}>
        {isSfxTarget || isFxTarget ? 'WHAT NEEDS WORK (OPTIONAL)' : 'QUICK TAGS (OPTIONAL)'}
      </Text>
      <View style={st.chipGrid}>
        {issueTags.map(tag => {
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
        {loveTags.map(tag => {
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
      <Text style={[st.sectionLabel, { marginTop: 4 }]}>
        {isAddressed ? 'FOLLOW-UP NOTE' : 'YOUR NOTE'}
      </Text>
      <TextInput
        testID="feedback-note-input"
        value={note}
        onChangeText={val => {
          isDirtyRef.current = true;
          lastSavedUpdatedAtRef.current = null;
          setJustSaved(false);
          setNote(val);
        }}
        placeholder={
          isAddressed
            ? isSfxTarget
              ? 'How does the updated sound effect feel over this song now? Dictate or type...'
              : isFxTarget
                ? 'How does the updated animation look now? Dictate or type follow-up notes...'
                : 'How does the updated version feel? Dictate or type follow-up notes...'
            : isSfxTarget
              ? 'Type or voice-dictate what to tweak (volume, timbre, pitch, blend with song, evo fanfare)...'
              : isFxTarget
                ? 'Type or voice-dictate what to tweak (card break, particles, speed, color, punch)...'
                : 'Type or voice-dictate what you like, dislike, or want changed...'
        }
        placeholderTextColor="#8B8177"
        multiline
        maxLength={FEEDBACK_MAX_NOTE_LENGTH}
        textAlignVertical="top"
        style={[st.noteInput, compact && st.noteInputCompact]}
      />

      {/* Action Buttons */}
      <View style={st.actionsRow}>
        {existing && !isAddressed ? (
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
            {justSaved ? 'Saved ✓' : isAddressed ? 'Save Follow-Up' : 'Save'}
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
  addressedHeaderPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1.5,
    backgroundColor: '#ECFDF5',
    borderColor: COLORS.tealSurface,
  },
  addressedHeaderPillText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.tealSurface,
    flexShrink: 1,
  },
  songContextBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F0FDF9',
    borderWidth: 1.5,
    borderColor: '#99F6E4',
  },
  songContextText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 15.5,
    color: '#0F766E',
    fontWeight: '600',
  },
  songContextBold: {
    fontWeight: '900',
    color: '#065F46',
  },
  ledgerBox: {
    backgroundColor: '#F0FDF9',
    borderWidth: 1.5,
    borderColor: COLORS.tealSurface,
    borderRadius: 10,
    padding: 9,
    gap: 7,
  },
  ledgerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  ledgerHeading: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: COLORS.tealSurface,
    flexShrink: 1,
  },
  ledgerRoundCard: {
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 1,
    borderColor: '#CBEAE3',
    borderRadius: 8,
    padding: 8,
    gap: 4,
  },
  ledgerRoundHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    flexWrap: 'wrap',
  },
  ledgerRoundLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#5C544B',
    flexShrink: 1,
  },
  ledgerRoundPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  ledgerMicroPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  ledgerMicroText: {
    fontSize: 10,
    fontWeight: '800',
  },
  ledgerVersionPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: '#CCFBF1',
    borderWidth: 1,
    borderColor: COLORS.tealSurface,
  },
  ledgerVersionText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.tealSurface,
  },
  ledgerTagsLine: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6E6257',
  },
  ledgerOldNote: {
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.slateCharcoal,
  },
  ledgerFieldBold: {
    fontWeight: '800',
    color: '#5C544B',
  },
  ledgerAiBox: {
    backgroundColor: '#ECFDF5',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 5,
  },
  ledgerAiText: {
    fontSize: 12,
    lineHeight: 17,
    color: '#065F46',
  },
  ledgerAiBold: {
    fontWeight: '900',
    color: '#0F766E',
  },
  ledgerFollowupPrompt: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.tealSurface,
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
