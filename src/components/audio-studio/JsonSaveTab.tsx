/**
 * Tab 7: Save Player Configuration, Revert, Reset Factory Defaults,
 * Copy Full JSON (to paste back as new game defaults), and Paste / Import JSON.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { AudioConfigStore, type AudioConfigSnapshot } from '@/audio/config';
import { copyToClipboard } from '@/utils/clipboard';
import { RADIUS } from '@/utils/colors';
import { BODY_FONT, MONO_FONT } from '@/utils/fonts';
import { STUDIO_COLORS, SectionCard, StudioChip } from './AudioControls';

export interface JsonSaveTabProps {
  snap: AudioConfigSnapshot;
}

export const JsonSaveTab: React.FC<JsonSaveTabProps> = ({ snap }) => {
  const [copied, setCopied] = useState(false);
  const [showJsonPreview, setShowJsonPreview] = useState(false);
  const [pasteInput, setPasteInput] = useState('');
  const [importStatus, setImportStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const fullJson = useMemo(() => {
    void snap.version;
    return AudioConfigStore.exportJson(true);
  }, [snap.version]);

  const handleSave = () => {
    AudioConfigStore.save();
    setSaveFeedback('Configuration saved! Your audio mix persists across sessions and applies in every game mode.');
    setConfirmReset(false);
  };

  const handleRevert = () => {
    AudioConfigStore.revert();
    setSaveFeedback('Reverted unsaved edits back to your last saved configuration.');
    setConfirmReset(false);
  };

  const handleResetAll = () => {
    AudioConfigStore.reset({ save: true });
    setConfirmReset(false);
    setSaveFeedback('Reset all audio settings back to Factory Defaults and saved.');
  };

  const handleCopyJson = async () => {
    const ok = await copyToClipboard(fullJson);
    setCopied(true);
    setShowJsonPreview(true);
    setSaveFeedback(
      ok
        ? 'Full Audio Config JSON copied to clipboard! Paste it back into chat to bake in as new defaults.'
        : 'Clipboard blocked — select and copy the JSON directly from the box below.'
    );
  };

  const handleImport = (andSave: boolean) => {
    const res = AudioConfigStore.importJson(pasteInput, { save: andSave });
    if (!res.ok) {
      setImportStatus({ ok: false, msg: res.error ?? 'Import failed.' });
      return;
    }
    setImportStatus({
      ok: true,
      msg: `Imported ${res.mode} JSON cleanly${andSave ? ' and saved' : ' (live preview — click Save to persist)'}!`,
    });
    setPasteInput('');
  };

  return (
    <View style={st.col}>
      {/* Save / Revert / Reset */}
      <SectionCard
        title="Player Configuration Storage"
        subtitle={
          snap.isDirty
            ? 'You have unsaved edits currently auditioning live.'
            : 'All current settings are saved to local storage.'
        }
        icon="lorc/checked-shield"
        modified={snap.isDirty}
      >
        <View style={st.actionGrid}>
          <TouchableOpacity
            testID="studio-save-config"
            onPress={handleSave}
            style={[st.bigBtn, st.bigBtnPrimary]}
            accessibilityRole="button"
          >
            <Text style={st.bigBtnTextDark}>
              {snap.isDirty ? 'SAVE CONFIGURATION*' : 'SAVE CONFIGURATION'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="studio-revert-config"
            onPress={handleRevert}
            disabled={!snap.isDirty}
            style={[st.bigBtn, st.bigBtnOutline, !snap.isDirty && { opacity: 0.45 }]}
            accessibilityRole="button"
          >
            <Text style={st.bigBtnTextDark}>REVERT UNSAVED</Text>
          </TouchableOpacity>
        </View>

        {!confirmReset ? (
          <TouchableOpacity
            testID="studio-reset-all"
            onPress={() => setConfirmReset(true)}
            style={[st.bigBtn, st.bigBtnDangerOutline]}
            accessibilityRole="button"
          >
            <Text style={st.bigBtnTextDanger}>RESET ALL TO FACTORY DEFAULTS</Text>
          </TouchableOpacity>
        ) : (
          <View style={st.confirmBox}>
            <Text style={st.confirmText}>
              Reset every volume, EQ, arrangement, weapon, cue, synth patch, and ambience setting back to Factory Defaults?
            </Text>
            <View style={st.actionGrid}>
              <TouchableOpacity
                testID="studio-reset-cancel"
                onPress={() => setConfirmReset(false)}
                style={[st.bigBtn, st.bigBtnOutline]}
              >
                <Text style={st.bigBtnTextDark}>CANCEL</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="studio-reset-confirm"
                onPress={handleResetAll}
                style={[st.bigBtn, st.bigBtnDanger]}
              >
                <Text style={st.bigBtnTextWhite}>CONFIRM RESET</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {saveFeedback ? (
          <Text testID="studio-save-feedback" style={st.successText}>
            {saveFeedback}
          </Text>
        ) : null}

        {/* Modified Sections Overview */}
        <View style={st.modBox}>
          <Text style={st.modHeading}>
            MODIFIED SECTIONS ({snap.modifiedSections.length})
          </Text>
          {snap.modifiedSections.length === 0 ? (
            <Text style={st.mutedText}>Everything matches Factory Defaults.</Text>
          ) : (
            <View style={st.wrap}>
              {snap.modifiedSections.map((sec) => (
                <StudioChip
                  key={sec}
                  label={`${sec} ×`}
                  small
                  accent="teal"
                  active
                  onPress={() => AudioConfigStore.resetSection(sec)}
                />
              ))}
            </View>
          )}
        </View>
      </SectionCard>

      {/* Copy Full JSON */}
      <SectionCard
        title="Export Full JSON (Copy for New Defaults)"
        subtitle="Copies the complete versioned audio configuration JSON so you can paste it back to bake in new defaults"
        icon="lorc/scroll-unfurled"
      >
        <View style={st.actionGrid}>
          <TouchableOpacity
            testID="studio-copy-json"
            onPress={handleCopyJson}
            style={[st.bigBtn, st.bigBtnTeal]}
            accessibilityRole="button"
          >
            <Text style={st.bigBtnTextWhite}>{copied ? 'COPIED JSON' : 'COPY JSON'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="studio-toggle-json-preview"
            onPress={() => setShowJsonPreview((v) => !v)}
            style={[st.bigBtn, st.bigBtnOutline]}
            accessibilityRole="button"
          >
            <Text style={st.bigBtnTextDark}>
              {showJsonPreview ? 'HIDE JSON' : 'VIEW JSON'}
            </Text>
          </TouchableOpacity>
        </View>
        <Text style={st.mutedText}>
          Schema v{snap.draft.schemaVersion} · {Math.round(fullJson.length / 1024)} KB full JSON snapshot
        </Text>
        {showJsonPreview ? (
          <TextInput
            testID="studio-json-preview"
            value={fullJson}
            editable={false}
            multiline
            selectTextOnFocus
            style={st.jsonBox}
          />
        ) : null}
      </SectionCard>

      {/* Paste / Import JSON */}
      <SectionCard
        title="Paste / Import JSON"
        subtitle="Paste a full exported JSON or a partial JSON override snippet (e.g. { &quot;volumes&quot;: { &quot;music&quot;: 0.7 } })"
        icon="lorc/return-arrow"
      >
        <TextInput
          testID="studio-import-input"
          value={pasteInput}
          onChangeText={(t) => {
            setPasteInput(t);
            setImportStatus(null);
          }}
          placeholder='Paste full AudioConfig JSON or partial override {"volumes": {"music": 0.7}}…'
          placeholderTextColor={STUDIO_COLORS.muted}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          style={st.jsonInput}
        />
        <View style={st.actionGrid}>
          <TouchableOpacity
            testID="studio-import-apply"
            onPress={() => handleImport(false)}
            style={[st.bigBtn, st.bigBtnOutline]}
            accessibilityRole="button"
          >
            <Text style={st.bigBtnTextDark}>APPLY LIVE PREVIEW</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="studio-import-apply-save"
            onPress={() => handleImport(true)}
            style={[st.bigBtn, st.bigBtnPrimary]}
            accessibilityRole="button"
          >
            <Text style={st.bigBtnTextDark}>APPLY &amp; SAVE</Text>
          </TouchableOpacity>
        </View>
        {importStatus ? (
          <Text
            testID="studio-import-status"
            style={importStatus.ok ? st.successText : st.errorText}
          >
            {importStatus.msg}
          </Text>
        ) : null}
      </SectionCard>
    </View>
  );
};

const st = StyleSheet.create({
  col: { gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bigBtn: {
    flex: 1,
    minWidth: 140,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: RADIUS.button,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: STUDIO_COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bigBtnPrimary: { backgroundColor: STUDIO_COLORS.yellow },
  bigBtnTeal: { backgroundColor: STUDIO_COLORS.teal },
  bigBtnOutline: { backgroundColor: STUDIO_COLORS.white },
  bigBtnDangerOutline: { backgroundColor: STUDIO_COLORS.white, borderColor: STUDIO_COLORS.red },
  bigBtnDanger: { backgroundColor: STUDIO_COLORS.red },
  bigBtnTextDark: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: STUDIO_COLORS.ink },
  bigBtnTextWhite: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: STUDIO_COLORS.white },
  bigBtnTextDanger: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: STUDIO_COLORS.red },
  confirmBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.red,
    borderRadius: 8,
    padding: 10,
    gap: 8,
  },
  confirmText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '600', color: STUDIO_COLORS.ink },
  modBox: {
    backgroundColor: STUDIO_COLORS.white,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: STUDIO_COLORS.borderSoft,
    padding: 8,
    gap: 6,
  },
  modHeading: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '900', color: STUDIO_COLORS.muted },
  mutedText: { fontFamily: BODY_FONT, fontSize: 11.5, color: STUDIO_COLORS.muted },
  successText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: STUDIO_COLORS.teal },
  errorText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: STUDIO_COLORS.red },
  jsonBox: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    lineHeight: 15,
    color: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.white,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.ink,
    borderRadius: 8,
    padding: 8,
    maxHeight: 260,
    minHeight: 140,
    textAlignVertical: 'top',
  },
  jsonInput: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    lineHeight: 16,
    color: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.white,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.ink,
    borderRadius: 8,
    padding: 8,
    minHeight: 110,
    textAlignVertical: 'top',
  },
});
