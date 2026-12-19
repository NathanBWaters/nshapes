/**
 * Shared one-thumb Feedback Composer used by the Quick Feedback Modal and both Decks.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import Icon from '@/components/Icon';
import { TactilePressable } from '@/adventure/components/ui';
import { sfx } from '@/audio';
import { COLORS, RADIUS } from '@/utils/colors';
import {
  FEEDBACK_MAX_NOTE_LENGTH, FEEDBACK_TAG_BY_ID, FEEDBACK_TAGS,
  isFxFeedbackTargetType, isSfxFeedbackTargetType,
  type FeedbackFightContext, type FeedbackLedgerEntry, type FeedbackTagId,
  type FeedbackTagMeta, type FeedbackTagScope, type FeedbackTargetType,
  type FeedbackVerdict, type ItemFeedbackEntry,
} from '../protocol';
import { buildFallbackLedgerEntry, clearItemFeedback, saveItemFeedback } from '../store';
import { fbSt, StatusPill, VERDICT_BY_ID, VERDICT_OPTIONS } from './feedbackUi';

const TAGS_BY_SCOPE: Record<FeedbackTagScope, { issue: readonly FeedbackTagMeta[]; love: readonly FeedbackTagMeta[] }> = {
  item: { issue: FEEDBACK_TAGS.filter(t => t.scope === 'item' && t.group !== 'love'), love: FEEDBACK_TAGS.filter(t => t.scope === 'item' && t.group === 'love') },
  fx: { issue: FEEDBACK_TAGS.filter(t => t.scope === 'fx' && t.group === 'fx_issue'), love: FEEDBACK_TAGS.filter(t => t.scope === 'fx' && t.group === 'fx_love') },
  sfx: { issue: FEEDBACK_TAGS.filter(t => t.scope === 'sfx' && t.group === 'sfx_issue'), love: FEEDBACK_TAGS.filter(t => t.scope === 'sfx' && t.group === 'sfx_love') },
};

const NOTE_PLACEHOLDERS: Record<FeedbackTagScope, { open: string; addressed: string }> = {
  sfx: { open: 'Type or voice-dictate what to tweak (volume, timbre, pitch, blend with song, evo fanfare)...', addressed: 'How does the updated sound effect feel over this song now? Dictate or type...' },
  fx: { open: 'Type or voice-dictate what to tweak (card break, particles, speed, color, punch)...', addressed: 'How does the updated animation look now? Dictate or type follow-up notes...' },
  item: { open: 'Type or voice-dictate what you like, dislike, or want changed...', addressed: 'How does the updated version feel? Dictate or type follow-up notes...' },
};

interface DraftState { verdict: FeedbackVerdict | null; tags: FeedbackTagId[]; note: string }
const EMPTY_DRAFT: DraftState = { verdict: null, tags: [], note: '' };
const draftFromEntry = (status?: string, verdict?: FeedbackVerdict, tags?: FeedbackTagId[], note?: string): DraftState =>
  status === 'addressed' ? EMPTY_DRAFT : { verdict: verdict ?? null, tags: tags ?? [], note: note ?? '' };

export interface FeedbackComposerProps {
  targetType: FeedbackTargetType;
  targetId: string;
  existing?: ItemFeedbackEntry;
  fightContext?: FeedbackFightContext;
  headerLabel?: string;
  headerAccent?: string;
  onSaveAndNext?: () => void;
  onSaved?: (entry: ItemFeedbackEntry) => void;
  compact?: boolean;
}

const TagChipGroup: React.FC<{
  tags: readonly FeedbackTagMeta[]; selected: readonly FeedbackTagId[]; love?: boolean; onToggle: (id: FeedbackTagId) => void;
}> = ({ tags, selected, love, onToggle }) => (
  <View style={fbSt.rowWrap}>
    {tags.map(tag => {
      const active = selected.includes(tag.id);
      return (
        <TactilePressable
          key={tag.id} testID={`feedback-tag-${tag.id}`} pressScale={0.95} translateY={1} hitSlop={0} accessibilityRole="button" accessibilityState={{ selected: active }}
          onPress={() => onToggle(tag.id)}
          style={[st.chip, love && st.chipLove, active && (love ? st.chipLoveOn : st.chipIssueOn)]}
        >
          <Text style={[st.chipText, active && (love ? st.chipLoveOnText : st.chipIssueOnText)]}>{tag.shortLabel}</Text>
        </TactilePressable>
      );
    })}
  </View>
);

export const FeedbackComposer: React.FC<FeedbackComposerProps> = ({
  targetType, targetId, existing, fightContext, headerLabel, headerAccent, onSaveAndNext, onSaved, compact = false,
}) => {
  const isAddressed = existing?.status === 'addressed';
  const scope: FeedbackTagScope = isSfxFeedbackTargetType(targetType) ? 'sfx' : isFxFeedbackTargetType(targetType) ? 'fx' : 'item';
  const { issue: issueTags, love: loveTags } = TAGS_BY_SCOPE[scope];

  const [draft, setDraft] = useState<DraftState>(() => draftFromEntry(existing?.status, existing?.verdict, existing?.tags, existing?.note));
  const [justSaved, setJustSaved] = useState(false);

  const itemKey = `${targetType}:${targetId}`;
  const prevItemKeyRef = useRef(itemKey);
  const prevStatusRef = useRef(existing?.status);
  const isDirtyRef = useRef(false);
  const lastSavedAtRef = useRef<number | null>(null);
  const { status: exStatus, updatedAt: exUpdatedAt, verdict: exVerdict, tags: exTags, note: exNote } = existing ?? {};
  const exTagsKey = exTags ? exTags.join(',') : '';

  useEffect(() => {
    const itemChanged = prevItemKeyRef.current !== itemKey;
    const becameAddressed = exStatus === 'addressed' && prevStatusRef.current !== 'addressed';
    prevItemKeyRef.current = itemKey;
    prevStatusRef.current = exStatus;

    if (itemChanged || becameAddressed) {
      isDirtyRef.current = false;
      lastSavedAtRef.current = null;
      setDraft(becameAddressed && !itemChanged ? EMPTY_DRAFT : draftFromEntry(exStatus, exVerdict, exTags, exNote));
      setJustSaved(false);
      return;
    }
    if (lastSavedAtRef.current !== null && exUpdatedAt === lastSavedAtRef.current) return;
    if (isDirtyRef.current) return;
    setDraft(draftFromEntry(exStatus, exVerdict, exTags, exNote));
  }, [itemKey, exStatus, exUpdatedAt, exVerdict, exTagsKey, exNote, exTags]);

  const editDraft = (updater: (cur: DraftState) => DraftState, click?: boolean) => {
    if (click) sfx('click');
    isDirtyRef.current = true;
    lastSavedAtRef.current = null;
    setJustSaved(false);
    setDraft(updater);
  };

  const canSave = draft.verdict !== null || draft.tags.length > 0 || draft.note.trim().length > 0;

  const commit = (advance: boolean) => {
    if (!canSave) return;
    const verdict: FeedbackVerdict =
      draft.verdict ??
      (draft.tags.some(t => loveTags.some(l => l.id === t)) && !draft.tags.some(t => issueTags.some(i => i.id === t)) ? 'love' : 'needs_work');
    const saved = saveItemFeedback({ targetType, targetId, verdict, tags: draft.tags, note: draft.note, fightContext });
    sfx('confirm');
    isDirtyRef.current = false;
    lastSavedAtRef.current = saved.updatedAt;
    setDraft(cur => ({ ...cur, verdict: saved.verdict }));
    setJustSaved(true);
    onSaved?.(saved);
    if (advance && onSaveAndNext) onSaveAndNext();
  };

  const handleClear = () => {
    sfx('click');
    isDirtyRef.current = false;
    lastSavedAtRef.current = null;
    clearItemFeedback(targetType, targetId);
    setDraft(EMPTY_DRAFT);
    setJustSaved(false);
  };

  const savedMeta = existing ? VERDICT_BY_ID[existing.verdict] : undefined;
  const ledgerEntries: FeedbackLedgerEntry[] = existing?.history?.length
    ? existing.history
    : isAddressed && existing ? [buildFallbackLedgerEntry(existing, `addressed:${existing.id}`)] : [];

  return (
    <View style={[st.wrap, compact && st.wrapCompact, headerAccent ? { borderColor: headerAccent } : null]} testID={`feedback-composer-${targetType}-${targetId}`}>
      {headerLabel ? (
        <View style={st.header}>
          <Text style={[st.headerLabel, headerAccent ? { color: headerAccent } : null]} numberOfLines={1}>{headerLabel}</Text>
          {isAddressed ? (
            <StatusPill testID={`feedback-saved-badge-${targetType}-${targetId}`} label={`✓ Fixed${existing?.resolvedInVersion ? ` v${existing.resolvedInVersion}` : ''}`} bg="#ECFDF5" border={COLORS.tealSurface} text={COLORS.tealSurface} />
          ) : existing && savedMeta ? (
            <StatusPill testID={`feedback-saved-badge-${targetType}-${targetId}`} label={`✓ ${savedMeta.label}`} bg={savedMeta.bg} border={savedMeta.border} text={savedMeta.text} />
          ) : (
            <Text style={st.unrated}>Not rated yet</Text>
          )}
        </View>
      ) : null}

      {fightContext?.songTitle || existing?.fightContext?.songTitle ? (
        <View style={st.songBar} testID="feedback-song-context-badge">
          <Icon name="delapouite/sound-on" size={13} color="#0F766E" noShadow />
          <Text style={st.songText} numberOfLines={2}>
            {fightContext?.songTitle ? (
              <><Text style={st.songBold}>Tagging song: </Text>{fightContext.songTitle}{fightContext.musicPlaying ? ' · Music ON' : ' · Music OFF'}{fightContext.sfxMode ? ` · ${fightContext.sfxMode}` : ''}</>
            ) : null}
            {existing?.fightContext?.songTitle && existing.fightContext.songTitle !== fightContext?.songTitle ? (
              <>{fightContext?.songTitle ? '  (Saved w/ ' : 'Saved with song: '}{existing.fightContext.songTitle}{fightContext?.songTitle ? ')' : ''}</>
            ) : null}
          </Text>
        </View>
      ) : null}

      {ledgerEntries.length > 0 ? (
        <View style={st.ledgerBox} testID="feedback-change-ledger">
          <View style={fbSt.rowGap6}>
            <Icon name="lorc/checked-shield" size={14} color={COLORS.tealSurface} noShadow />
            <Text style={st.ledgerHeading} numberOfLines={1}>
              CHANGE LEDGER ({ledgerEntries.length} {ledgerEntries.length === 1 ? 'ROUND' : 'ROUNDS'})
            </Text>
          </View>
          {ledgerEntries.map(round => {
            const rv = VERDICT_BY_ID[round.verdict];
            return (
              <View key={round.id} style={st.ledgerCard} testID={`feedback-ledger-round-${round.round}`}>
                <View style={[fbSt.rowBetween, { flexWrap: 'wrap', gap: 6 }]}>
                  <Text style={st.ledgerRoundLabel} numberOfLines={1}>Round {round.round}{round.appVersion ? ` · v${round.appVersion}` : ''}</Text>
                  <View style={fbSt.rowGap4}>
                    {rv ? <StatusPill compact label={rv.label} bg={rv.bg} border={rv.border} text={rv.text} /> : null}
                    {round.resolvedInVersion ? <StatusPill compact label={`Fixed v${round.resolvedInVersion}`} bg="#CCFBF1" border={COLORS.tealSurface} text={COLORS.tealSurface} /> : null}
                  </View>
                </View>
                {round.tags.length > 0 ? <Text style={st.ledgerTags}>Tags: {round.tags.map(t => FEEDBACK_TAG_BY_ID[t]?.shortLabel ?? t).join(' · ')}</Text> : null}
                {round.note ? <Text style={st.ledgerNote}><Text style={st.ledgerBold}>Your note: </Text>&ldquo;{round.note}&rdquo;</Text> : null}
                <View style={st.ledgerAiBox}>
                  <Text style={st.ledgerAiText}><Text style={st.ledgerAiBold}>AI changes: </Text>{round.agentReply || 'Marked addressed.'}</Text>
                </View>
              </View>
            );
          })}
          {isAddressed ? <Text style={st.ledgerPrompt} testID="feedback-addressed-banner">Updated — leave fresh notes below on how the new version feels!</Text> : null}
        </View>
      ) : null}

      <Text style={st.secLabel}>{isAddressed ? 'NEW FEEDBACK ON UPDATED ITEM' : 'VERDICT'}</Text>
      <View style={fbSt.rowWrap}>
        {VERDICT_OPTIONS.map(opt => {
          const active = draft.verdict === opt.id;
          return (
            <TactilePressable
              key={opt.id} testID={`feedback-verdict-${opt.id}`} pressScale={0.96} translateY={1} hitSlop={0} accessibilityRole="button" accessibilityState={{ selected: active }}
              onPress={() => editDraft(cur => ({ ...cur, verdict: opt.id }), true)}
              style={[st.verdictBtn, active && { backgroundColor: opt.bg, borderColor: opt.border }]}
            >
              <Icon name={opt.icon} size={16} color={active ? opt.iconColor : COLORS.slateCharcoal} noShadow />
              <Text style={[st.verdictText, active && { color: opt.text, fontWeight: '800' }]} numberOfLines={1}>{opt.label}</Text>
            </TactilePressable>
          );
        })}
      </View>

      <Text style={st.secLabel}>{scope === 'item' ? 'QUICK TAGS (OPTIONAL)' : 'WHAT NEEDS WORK (OPTIONAL)'}</Text>
      <TagChipGroup tags={issueTags} selected={draft.tags} onToggle={id => editDraft(cur => ({ ...cur, tags: cur.tags.includes(id) ? cur.tags.filter(t => t !== id) : [...cur.tags, id] }), true)} />

      <Text style={[st.secLabel, { marginTop: 4 }]}>WHAT&apos;S WORKING</Text>
      <TagChipGroup tags={loveTags} selected={draft.tags} love onToggle={id => editDraft(cur => ({ ...cur, tags: cur.tags.includes(id) ? cur.tags.filter(t => t !== id) : [...cur.tags, id] }), true)} />

      <Text style={[st.secLabel, { marginTop: 4 }]}>{isAddressed ? 'FOLLOW-UP NOTE' : 'YOUR NOTE'}</Text>
      <TextInput
        testID="feedback-note-input" value={draft.note} onChangeText={val => editDraft(cur => ({ ...cur, note: val }))}
        placeholder={NOTE_PLACEHOLDERS[scope][isAddressed ? 'addressed' : 'open']} placeholderTextColor="#8B8177"
        multiline maxLength={FEEDBACK_MAX_NOTE_LENGTH} textAlignVertical="top"
        style={[st.noteInput, compact && st.noteInputCompact]}
      />

      <View style={st.actionsRow}>
        {existing && !isAddressed ? (
          <TactilePressable testID="feedback-clear-btn" pressScale={0.96} translateY={1} hitSlop={0} accessibilityRole="button" onPress={handleClear} style={st.clearBtn}>
            <Text style={st.clearBtnText}>Clear</Text>
          </TactilePressable>
        ) : null}
        <TactilePressable
          testID="feedback-save-btn" pressScale={0.97} translateY={1} hitSlop={0} accessibilityRole="button" disabled={!canSave} onPress={() => commit(false)}
          style={[st.saveBtn, onSaveAndNext && st.saveBtnSec, !canSave && fbSt.disabled]}
        >
          <Text style={[st.saveBtnText, onSaveAndNext && st.saveBtnSecText]}>
            {justSaved ? 'Saved ✓' : isAddressed ? 'Save Follow-Up' : 'Save'}
          </Text>
        </TactilePressable>
        {onSaveAndNext ? (
          <TactilePressable testID="feedback-save-next-btn" pressScale={0.97} translateY={1} hitSlop={0} accessibilityRole="button" disabled={!canSave} onPress={() => commit(true)} style={[st.saveBtn, st.saveNextBtn, !canSave && fbSt.disabled]}>
            <Text style={st.saveBtnText}>Save &amp; Next →</Text>
          </TactilePressable>
        ) : null}
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  wrap: { gap: 8, backgroundColor: COLORS.ivoryCard, borderRadius: RADIUS.module, borderWidth: 2, borderColor: COLORS.slateCharcoal, padding: 12 },
  wrapCompact: { padding: 10, gap: 6 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingBottom: 4, borderBottomWidth: 1, borderColor: '#E5DDD3' },
  headerLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 0.7, color: COLORS.slateCharcoal, flexShrink: 1 },
  unrated: { fontSize: 10.5, fontWeight: '700', color: '#8B8177' },
  songBar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8, backgroundColor: '#F0FDF9', borderWidth: 1.5, borderColor: '#99F6E4' },
  songText: { flex: 1, fontSize: 11.5, lineHeight: 15.5, color: '#0F766E', fontWeight: '600' },
  songBold: { fontWeight: '900', color: '#065F46' },
  ledgerBox: { backgroundColor: '#F0FDF9', borderWidth: 1.5, borderColor: COLORS.tealSurface, borderRadius: 10, padding: 9, gap: 7 },
  ledgerHeading: { fontSize: 11, fontWeight: '900', letterSpacing: 0.6, color: COLORS.tealSurface, flexShrink: 1 },
  ledgerCard: { backgroundColor: COLORS.canvasWhite, borderWidth: 1, borderColor: '#CBEAE3', borderRadius: 8, padding: 8, gap: 4 },
  ledgerRoundLabel: { fontSize: 11, fontWeight: '800', color: '#5C544B', flexShrink: 1 },
  ledgerTags: { fontSize: 11, fontWeight: '700', color: '#6E6257' },
  ledgerNote: { fontSize: 12, lineHeight: 17, color: COLORS.slateCharcoal },
  ledgerBold: { fontWeight: '800', color: '#5C544B' },
  ledgerAiBox: { backgroundColor: '#ECFDF5', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 5 },
  ledgerAiText: { fontSize: 12, lineHeight: 17, color: '#065F46' },
  ledgerAiBold: { fontWeight: '900', color: '#0F766E' },
  ledgerPrompt: { fontSize: 11.5, fontWeight: '800', color: COLORS.tealSurface },
  secLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.7, color: '#6E6257' },
  verdictBtn: { flexGrow: 1, flexBasis: '22%', minWidth: 74, minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 10, borderWidth: 2, borderColor: '#D6CEC4', backgroundColor: COLORS.canvasWhite },
  verdictText: { fontSize: 12, fontWeight: '700', color: COLORS.slateCharcoal, flexShrink: 1 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1.5, borderColor: '#D6CEC4', backgroundColor: COLORS.canvasWhite },
  chipLove: { borderColor: '#BFDCD7' },
  chipIssueOn: { backgroundColor: '#FEF3C7', borderColor: '#B45309' },
  chipIssueOnText: { color: '#92400E', fontWeight: '800' },
  chipLoveOn: { backgroundColor: '#CCFBF1', borderColor: COLORS.tealSurface },
  chipLoveOnText: { color: '#0F766E', fontWeight: '800' },
  chipText: { fontSize: 12, fontWeight: '600', color: COLORS.slateCharcoal },
  noteInput: { minHeight: 74, maxHeight: 140, backgroundColor: COLORS.canvasWhite, borderWidth: 2, borderColor: '#D6CEC4', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14, color: COLORS.slateCharcoal },
  noteInputCompact: { minHeight: 60, maxHeight: 110 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  clearBtn: { paddingHorizontal: 12, paddingVertical: 11, borderRadius: RADIUS.button, borderWidth: 2, borderColor: '#D6CEC4', backgroundColor: COLORS.canvasWhite },
  clearBtnText: { fontSize: 13, fontWeight: '700', color: '#6E6257' },
  saveBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 11, paddingHorizontal: 14, borderRadius: RADIUS.button, borderWidth: 2, borderColor: COLORS.deepOnyx, backgroundColor: COLORS.actionYellow },
  saveBtnSec: { flex: 0.7, backgroundColor: COLORS.canvasWhite, borderColor: COLORS.slateCharcoal },
  saveNextBtn: { flex: 1.3 },
  saveBtnText: { fontSize: 14, fontWeight: '900', color: COLORS.deepOnyx },
  saveBtnSecText: { color: COLORS.slateCharcoal },
});
