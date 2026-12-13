/** Tab 7: Save Player Configuration, Revert, Reset Factory Defaults, Export & Import JSON. */
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { AudioConfigStore, type AudioConfigSnapshot } from '@/audio/config';
import { copyToClipboard } from '@/utils/clipboard';
import { BODY_FONT, MONO_FONT } from '@/utils/fonts';
import { STUDIO_COLORS, SectionCard, StudioActionBtn, StudioChip, studioSt } from './AudioControls';

export interface JsonSaveTabProps { snap: AudioConfigSnapshot }

export const JsonSaveTab: React.FC<JsonSaveTabProps> = ({ snap }) => {
  const [copied, setCopied] = useState(false);
  const [showJsonPreview, setShowJsonPreview] = useState(false);
  const [pasteInput, setPasteInput] = useState('');
  const [importStatus, setImportStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const fullJson = useMemo(() => { void snap.version; return AudioConfigStore.exportJson(true); }, [snap.version]);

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
  const handleImport = (save: boolean) => {
    const res = AudioConfigStore.importJson(pasteInput, { save });
    if (!res.ok) { setImportStatus({ ok: false, msg: res.error ?? 'Import failed.' }); return; }
    setImportStatus({ ok: true, msg: `Imported ${res.mode} JSON cleanly${save ? ' and saved' : ' (live preview — click Save to persist)'}!` });
    setPasteInput('');
  };

  return (
    <View style={studioSt.col}>
      <SectionCard
        title="Player Configuration Storage"
        subtitle={snap.isDirty ? 'You have unsaved edits currently auditioning live.' : 'All current settings are saved to local storage.'}
        icon="lorc/checked-shield" modified={snap.isDirty}
      >
        <View style={studioSt.actionGrid}>
          <StudioActionBtn testID="studio-save-config" flex variant="primary" label={snap.isDirty ? 'SAVE CONFIGURATION*' : 'SAVE CONFIGURATION'} onPress={() => { AudioConfigStore.save(); setSaveFeedback('Configuration saved! Your audio mix persists across sessions and applies in every game mode.'); setConfirmReset(false); }} />
          <StudioActionBtn testID="studio-revert-config" flex variant="outline" disabled={!snap.isDirty} label="REVERT UNSAVED" onPress={() => { AudioConfigStore.revert(); setSaveFeedback('Reverted unsaved edits back to your last saved configuration.'); setConfirmReset(false); }} />
        </View>
        {!confirmReset ? (
          <StudioActionBtn testID="studio-reset-all" variant="dangerOutline" label="RESET ALL TO FACTORY DEFAULTS" onPress={() => setConfirmReset(true)} />
        ) : (
          <View style={st.confirmBox}>
            <Text style={st.confirmText}>Reset every volume, EQ, arrangement, weapon, cue, synth patch, and ambience setting back to Factory Defaults?</Text>
            <View style={studioSt.actionGrid}>
              <StudioActionBtn testID="studio-reset-cancel" flex variant="outline" label="CANCEL" onPress={() => setConfirmReset(false)} />
              <StudioActionBtn testID="studio-reset-confirm" flex variant="danger" label="CONFIRM RESET" onPress={() => { AudioConfigStore.reset({ save: true }); setConfirmReset(false); setSaveFeedback('Reset all audio settings back to Factory Defaults and saved.'); }} />
            </View>
          </View>
        )}
        {saveFeedback ? <Text testID="studio-save-feedback" style={st.successText}>{saveFeedback}</Text> : null}
        <View style={studioSt.borderedRow}>
          <Text style={[studioSt.subHeading, { marginTop: 0, marginBottom: 4 }]}>MODIFIED SECTIONS ({snap.modifiedSections.length})</Text>
          {snap.modifiedSections.length === 0 ? (
            <Text style={studioSt.hintText}>Everything matches Factory Defaults.</Text>
          ) : (
            <View style={studioSt.wrap}>
              {snap.modifiedSections.map((sec) => <StudioChip key={sec} label={`${sec} ×`} small accent="teal" active onPress={() => AudioConfigStore.resetSection(sec)} />)}
            </View>
          )}
        </View>
      </SectionCard>

      <SectionCard title="Export Full JSON (Copy for New Defaults)" subtitle="Copies the complete versioned audio configuration JSON so you can paste it back to bake in new defaults" icon="lorc/scroll-unfurled">
        <View style={studioSt.actionGrid}>
          <StudioActionBtn testID="studio-copy-json" flex variant="teal" label={copied ? 'COPIED JSON' : 'COPY JSON'} onPress={handleCopyJson} />
          <StudioActionBtn testID="studio-toggle-json-preview" flex variant="outline" label={showJsonPreview ? 'HIDE JSON' : 'VIEW JSON'} onPress={() => setShowJsonPreview((v) => !v)} />
        </View>
        <Text style={studioSt.hintText}>Schema v{snap.draft.schemaVersion} · {Math.round(fullJson.length / 1024)} KB full JSON snapshot</Text>
        {showJsonPreview ? <TextInput testID="studio-json-preview" value={fullJson} editable={false} multiline selectTextOnFocus style={[st.jsonArea, { maxHeight: 260, minHeight: 140, fontSize: 10.5, lineHeight: 15 }]} /> : null}
      </SectionCard>

      <SectionCard title="Paste / Import JSON" subtitle='Paste a full exported JSON or a partial JSON override snippet (e.g. { "volumes": { "music": 0.7 } })' icon="lorc/return-arrow">
        <TextInput
          testID="studio-import-input" value={pasteInput}
          onChangeText={(t) => { setPasteInput(t); setImportStatus(null); }}
          placeholder='Paste full AudioConfig JSON or partial override {"volumes": {"music": 0.7}}…'
          placeholderTextColor={STUDIO_COLORS.muted} multiline autoCapitalize="none" autoCorrect={false}
          style={[st.jsonArea, { minHeight: 110, fontSize: 11, lineHeight: 16 }]}
        />
        <View style={studioSt.actionGrid}>
          <StudioActionBtn testID="studio-import-apply" flex variant="outline" label="APPLY LIVE PREVIEW" onPress={() => handleImport(false)} />
          <StudioActionBtn testID="studio-import-apply-save" flex variant="primary" label="APPLY & SAVE" onPress={() => handleImport(true)} />
        </View>
        {importStatus ? <Text testID="studio-import-status" style={importStatus.ok ? st.successText : st.errorText}>{importStatus.msg}</Text> : null}
      </SectionCard>
    </View>
  );
};

const st = StyleSheet.create({
  confirmBox: { backgroundColor: '#FEF2F2', borderWidth: 1.5, borderColor: STUDIO_COLORS.red, borderRadius: 8, padding: 10, gap: 8 },
  confirmText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '600', color: STUDIO_COLORS.ink },
  successText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: STUDIO_COLORS.teal },
  errorText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: STUDIO_COLORS.red },
  jsonArea: { fontFamily: MONO_FONT, color: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.white, borderWidth: 1.5, borderColor: STUDIO_COLORS.ink, borderRadius: 8, padding: 8, textAlignVertical: 'top' },
});
