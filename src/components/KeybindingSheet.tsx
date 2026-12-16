/**
 * Visual Desktop Keyboard & Keybinding Configuration Sheet (Sakurai Ep. #195).
 */
import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { COLORS, PAPER, RADIUS } from '@/utils/colors';
import { WEB_POINTER } from '@/utils/webStyle';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { playSound } from '@/utils/sounds';
import { triggerHaptic } from '@/utils/haptics';
import {
  CARD_SLOT_ACTIONS, formatActionKeys, formatKeyLabel, getDuplicateKeyMap, KEY_ACTION_META,
  KeybindingsStorage, useKeybindings, type KeyAction, type KeybindingPresetId,
} from '@/utils/keybindings';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import Icon from './Icon';
import { MotionModal } from './MotionModal';
import { CorrugatedFrame, ScallopedHeader, StitchedButton } from './papercraft';
import { NineSlicePlate } from './papercraft/NineSlicePlate';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from './papercraft/nb3BattleUiAssets';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from './papercraft/nb3HubAssets';
import { useModalMotion } from './ScreenTransition';

export interface KeybindingSheetProps {
  visible: boolean;
  onClose: () => void;
  profileId?: string;
}

const PRIMARY_ACTIONS: readonly KeyAction[] = ['confirm', 'cancel', 'hint', 'retry', 'sacrifice', 'clear'];
const DIAGRAM_SLOTS = CARD_SLOT_ACTIONS.slice(0, 12);
const PRESET_OPTIONS: readonly { id: KeybindingPresetId; label: string; hint: string }[] = [
  { id: 'standard', label: 'Combined', hint: '1-9 & QWE' },
  { id: 'numeric', label: 'Numeric', hint: '1-9 / 0 / - / =' },
  { id: 'spatial', label: 'Spatial', hint: 'QWE / ASD / ZXC' },
];
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

const KeybindingSheet: React.FC<KeybindingSheetProps> = ({ visible, onClose, profileId = 'default' }) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { height: winH } = useWindowDimensions();
  const maxInnerSheetH = Math.max(260, Math.floor((winH - insets.top - insets.bottom - 20) * 0.92) - 22);
  const bindings = useKeybindings(profileId);
  const [listeningAction, setListeningAction] = useState<KeyAction | null>(null);
  const [bindMode, setBindMode] = useState<'replace' | 'add'>('replace');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (visible) { setListeningAction(null); setBindMode('replace'); setStatusMessage(null); }
  }, [visible]);

  const duplicateMap = useMemo(() => getDuplicateKeyMap(bindings), [bindings]);
  const handleClose = useCallback(() => { setListeningAction(null); onClose(); }, [onClose]);

  const commitKeyForAction = useCallback((action: KeyAction, key: string) => {
    const updated = KeybindingsStorage.bindAction(action, key, { mode: bindMode, profileId });
    const meta = KEY_ACTION_META[action];
    const shared = getDuplicateKeyMap(updated)[key];
    setStatusMessage(
      shared && shared.length > 1
        ? `Bound ${formatKeyLabel(key)} to ${meta.shortLabel} (shared with ${shared.length - 1} other action${shared.length - 1 === 1 ? '' : 's'}).`
        : `Bound ${formatKeyLabel(key)} to ${meta.shortLabel}.`
    );
    setListeningAction(null);
    playSound('click');
  }, [bindMode, profileId]);

  useKeyboardNav({
    enabled: visible && listeningAction !== null, priority: KEY_PRIORITY.CAPTURE, profileId,
    onRawKey: key => { if (!listeningAction) return false; commitKeyForAction(listeningAction, key); return true; },
  });
  useKeyboardNav({ enabled: visible && listeningAction === null, priority: KEY_PRIORITY.OVERLAY, profileId, onCancel: handleClose });

  const tapAction = (fn: () => void) => { triggerHaptic('light'); playSound('click'); fn(); };
  const hasSharedKeysForAction = (action: KeyAction) => (bindings[action] ?? []).some(k => (duplicateMap[k]?.length ?? 0) > 1);

  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible, { travelY: 32, sheet: true });
  if (!rendered) return null;

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={() => (listeningAction ? setListeningAction(null) : handleClose())}>
      <View style={[styles.overlay, {
        paddingTop: Math.max(10, insets.top + 8), paddingBottom: Math.max(10, insets.bottom + 8),
        paddingLeft: Math.max(10, insets.left), paddingRight: Math.max(10, insets.right),
      }]} testID="keybinding-sheet" pointerEvents={closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.overlayBackdrop, backdropStyle]} />
        <Animated.View style={[styles.container, panelStyle]}>
          <CorrugatedFrame framePadding={7} corrugatedDepth={6} innerTone="cream" stitched showStackedPages={false}
            style={styles.frameOuter} innerStyle={[styles.frameInner, { maxHeight: maxInnerSheetH }]}>
            <NineSlicePlate source={NB3_BATTLE_UI_ASSETS.briefingSheetCream} slice={NB3_BATTLE_UI_SLICES.briefingSheetCream.slice}
              edgeWidth={{ top: 18, right: 18, bottom: 20, left: 18 }} />
            <ScallopedHeader tone="teal" title="KEYBOARD CONTROLS" usePaperTitle icon="lorc/gear-hammer"
              rightSlot={
                <TouchableOpacity testID="keybinding-close" onPress={handleClose} accessibilityRole="button"
                  accessibilityLabel="Close Keyboard Controls" style={styles.closeButton}>
                  <Image source={NB3_BATTLE_UI_ASSETS.briefingCloseBtn} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: 36, height: 36 }} />
                </TouchableOpacity>
              } />

            <Animated.View style={[{ flexShrink: 1, minHeight: 0 }, contentStyle]}>
              {listeningAction && (
                <View style={styles.listeningBanner} testID="keybinding-listening-banner">
                  <View style={styles.flexCol}>
                    <Text style={styles.listeningTitle}>Press any key for {KEY_ACTION_META[listeningAction].label}</Text>
                    <Text style={styles.listeningSub}>
                      {bindMode === 'add' ? 'Adding a secondary key (existing keys stay bound).' : 'Replaces current key. Duplicate bindings across actions are allowed.'}
                    </Text>
                  </View>
                  <TouchableOpacity testID="keybinding-cancel-listen" onPress={() => setListeningAction(null)} accessibilityRole="button" style={styles.cancelListenBtn}>
                    <Text style={styles.cancelListenText}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              )}
              {statusMessage && !listeningAction && (
                <View style={styles.statusBanner} testID="keybinding-status">
                  <Text style={styles.statusText}>{statusMessage}</Text>
                </View>
              )}

              <ScrollView style={styles.scrollArea} contentContainerStyle={styles.content} bounces={false}>
                <View style={styles.sectionBox} testID="keybinding-visual-diagram">
                  <NineSlicePlate source={NB3_HUB_ASSETS.cardCream} slice={NB3_HUB_SLICES.cardCream.slice} edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }} />
                  <View style={styles.sectionHeadRow}>
                    <Text style={styles.sectionTitle}>BOARD KEYMAP DIAGRAM</Text>
                    <Text style={styles.sectionHint}>Tap any card slot to rebind</Text>
                  </View>
                  <View style={styles.diagramGrid}>
                    {DIAGRAM_SLOTS.map((slotAction, idx) => {
                      const active = listeningAction === slotAction;
                      const shared = hasSharedKeysForAction(slotAction);
                      const keys = bindings[slotAction] ?? [];
                      return (
                        <Pressable key={slotAction} testID={`keybinding-diagram-${slotAction}`}
                          onPress={() => tapAction(() => { setStatusMessage(null); setListeningAction(p => (p === slotAction ? null : slotAction)); })}
                          accessibilityRole="button" accessibilityLabel={`Rebind Card ${idx + 1}: currently ${formatActionKeys(keys)}`}
                          style={({ pressed }) => [styles.diagramCell, active && styles.listeningCell, shared && !active && styles.diagramCellShared, pressed && styles.pressed, WEB_POINTER]}>
                          <Text style={styles.diagramSlotNum}>#{idx + 1}</Text>
                          <Text style={styles.diagramKeyText} numberOfLines={1}>{active ? 'PRESS...' : formatActionKeys(keys)}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.quickTools}>
                  <View style={styles.modeRow}>
                    {([['replace', 'Replace Key'], ['add', 'Add Extra Key']] as const).map(([mode, label]) => (
                      <TouchableOpacity key={mode} testID={`keybinding-mode-${mode}`} onPress={() => setBindMode(mode)}
                        accessibilityRole="button" accessibilityState={{ selected: bindMode === mode }}
                        style={[styles.modePill, bindMode === mode && styles.modePillActive]}>
                        <Text style={[styles.modePillText, bindMode === mode && styles.modePillTextActive]}>{label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <TouchableOpacity testID="keybinding-swap-confirm-cancel" accessibilityRole="button" style={styles.swapBtn}
                    onPress={() => tapAction(() => {
                      const next = KeybindingsStorage.swapConfirmCancel(profileId);
                      setListeningAction(null);
                      setStatusMessage(`Swapped Confirm (${formatActionKeys(next.confirm)}) and Back (${formatActionKeys(next.cancel)}).`);
                    })}>
                    <Icon name="lorc/cycle" size={16} color={COLORS.deepOnyx} noShadow />
                    <Text style={styles.swapBtnText}>
                      Swap Confirm ({formatActionKeys(bindings.confirm)}) / Back ({formatActionKeys(bindings.cancel)})
                    </Text>
                  </TouchableOpacity>
                  <View style={styles.presetRow}>
                    {PRESET_OPTIONS.map(p => (
                      <TouchableOpacity key={p.id} testID={`keybinding-preset-${p.id}`} accessibilityRole="button" style={styles.presetBtn}
                        onPress={() => tapAction(() => {
                          KeybindingsStorage.applyPreset(p.id, profileId);
                          setListeningAction(null);
                          setStatusMessage(`Applied ${p.label} keyboard layout.`);
                        })}>
                        <Text style={styles.presetTitle}>{p.label}</Text>
                        <Text style={styles.presetHint}>{p.hint}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                <View style={styles.sectionBox}>
                  <NineSlicePlate source={NB3_HUB_ASSETS.cardCream} slice={NB3_HUB_SLICES.cardCream.slice} edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }} />
                  <Text style={styles.sectionTitle}>MENU & BATTLE ACTIONS</Text>
                  {PRIMARY_ACTIONS.map(action => {
                    const meta = KEY_ACTION_META[action];
                    const active = listeningAction === action;
                    const shared = hasSharedKeysForAction(action);
                    const keys = bindings[action] ?? [];
                    return (
                      <View key={action} style={styles.actionRow}>
                        <View style={styles.flexCol}>
                          <View style={styles.actionNameRow}>
                            <Text style={styles.actionLabel}>{meta.label}</Text>
                            {shared && <View style={styles.sharedBadge} testID={`keybinding-shared-${action}`}><Text style={styles.sharedBadgeText}>SHARED</Text></View>}
                          </View>
                          <Text style={styles.actionDesc}>{meta.description}</Text>
                        </View>
                        <TouchableOpacity testID={`keybinding-action-${action}`} accessibilityRole="button"
                          accessibilityLabel={`Bind ${meta.label}, currently ${formatActionKeys(keys)}`}
                          onPress={() => tapAction(() => { setStatusMessage(null); setListeningAction(p => (p === action ? null : action)); })}
                          style={[styles.keycapBtn, active && styles.listeningCell]}>
                          <Text style={styles.keycapText}>{active ? 'PRESS KEY' : formatActionKeys(keys)}</Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>

                <TouchableOpacity testID="keybinding-reset-defaults" accessibilityRole="button" style={styles.resetBtn}
                  onPress={() => tapAction(() => {
                    KeybindingsStorage.reset(profileId);
                    setListeningAction(null);
                    setStatusMessage('Restored default keyboard controls.');
                  })}>
                  <Icon name="lorc/recycle" size={16} color={COLORS.redSurface} noShadow />
                  <Text style={styles.resetBtnText}>Reset Default Keybindings</Text>
                </TouchableOpacity>
              </ScrollView>

              <View style={styles.doneBar}>
                <StitchedButton testID="keybinding-done" variant="gold" size="md" fullWidth label="DONE" onPress={handleClose} />
              </View>
            </Animated.View>
          </CorrugatedFrame>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const CENTER = { justifyContent: 'center' as const, alignItems: 'center' as const };
const styles = StyleSheet.create({
  overlay: { flex: 1, ...CENTER, padding: 12 },
  overlayBackdrop: { backgroundColor: 'rgba(24, 18, 14, 0.74)' },
  container: { width: '100%', maxWidth: 468, maxHeight: '94%' },
  frameOuter: { width: '100%' },
  frameInner: { flexShrink: 1, overflow: 'hidden' },
  closeButton: { position: 'relative', minWidth: 44, minHeight: 44, ...CENTER },
  flexCol: { flex: 1, minWidth: 0 },
  listeningBanner: { backgroundColor: PAPER.gold, borderBottomWidth: 2, borderBottomColor: PAPER.goldEdge, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  listeningTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '800', color: PAPER.ink },
  listeningSub: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '600', color: PAPER.ink, marginTop: 2 },
  cancelListenBtn: { minHeight: 44, minWidth: 64, paddingHorizontal: 12, borderRadius: RADIUS.button, backgroundColor: PAPER.cream, borderWidth: 1.5, borderColor: PAPER.kraftRim, ...CENTER },
  cancelListenText: { fontSize: 12, fontWeight: '800', color: PAPER.ink },
  statusBanner: { backgroundColor: '#E3F3EE', borderBottomWidth: 1, borderBottomColor: PAPER.teal, paddingHorizontal: 14, paddingVertical: 8 },
  statusText: { fontSize: 12, fontWeight: '700', color: PAPER.teal },
  scrollArea: { flexShrink: 1, minHeight: 0 },
  content: { padding: 14, gap: 12 },
  sectionBox: { position: 'relative', backgroundColor: 'transparent', borderRadius: RADIUS.module, padding: 13, gap: 8 },
  sectionHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { flexShrink: 1, fontSize: 11, fontWeight: '900', letterSpacing: 1, color: COLORS.slateCharcoal },
  sectionHint: { flexShrink: 1, fontSize: 11, fontWeight: '600', color: COLORS.slateCharcoal, opacity: 0.72 },
  diagramGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  diagramCell: { width: '31.5%', minHeight: 48, backgroundColor: COLORS.canvasWhite, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 3, borderColor: COLORS.slateCharcoal, padding: 6, ...CENTER, gap: 2 },
  listeningCell: { backgroundColor: COLORS.actionYellow, borderColor: COLORS.deepOnyx },
  diagramCellShared: { borderColor: COLORS.orangeSurface },
  diagramSlotNum: { fontSize: 10, fontWeight: '700', color: COLORS.slateCharcoal, opacity: 0.7 },
  diagramKeyText: { fontSize: 12, fontWeight: '800', fontFamily: MONO_FONT, color: COLORS.deepOnyx },
  pressed: { transform: [{ scale: 0.97 }], opacity: 0.9 },
  quickTools: { gap: 8 },
  modeRow: { flexDirection: 'row', gap: 8 },
  modePill: { flex: 1, minHeight: 44, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, backgroundColor: COLORS.paperBeige, ...CENTER, paddingHorizontal: 10 },
  modePillActive: { backgroundColor: COLORS.tealSurface, borderColor: COLORS.tealSurface },
  modePillText: { fontSize: 12, fontWeight: '800', color: COLORS.slateCharcoal },
  modePillTextActive: { color: COLORS.canvasWhite },
  swapBtn: { minHeight: 44, flexDirection: 'row', ...CENTER, gap: 8, backgroundColor: '#FFF8CC', borderRadius: RADIUS.button, borderWidth: 1.5, borderBottomWidth: 3, borderColor: COLORS.slateCharcoal, paddingHorizontal: 12, paddingVertical: 8 },
  swapBtnText: { flexShrink: 1, fontSize: 12, fontWeight: '800', color: COLORS.deepOnyx, textAlign: 'center' },
  presetRow: { flexDirection: 'row', gap: 6 },
  presetBtn: { flex: 1, minHeight: 44, backgroundColor: COLORS.canvasWhite, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, padding: 6, ...CENTER },
  presetTitle: { fontSize: 12, fontWeight: '800', color: COLORS.deepOnyx },
  presetHint: { fontSize: 10, fontWeight: '600', color: COLORS.slateCharcoal, opacity: 0.78 },
  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#DFD8CC' },
  actionNameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  actionLabel: { flexShrink: 1, fontSize: 13.5, fontWeight: '800', color: COLORS.deepOnyx },
  actionDesc: { flexShrink: 1, fontSize: 11, fontWeight: '500', color: COLORS.slateCharcoal, marginTop: 2 },
  sharedBadge: { backgroundColor: COLORS.orangeSurface, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  sharedBadgeText: { fontSize: 9, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.6 },
  keycapBtn: { minWidth: 96, minHeight: 44, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 6, backgroundColor: COLORS.canvasWhite, borderWidth: 1.5, borderBottomWidth: 3, borderColor: COLORS.slateCharcoal, ...CENTER },
  keycapText: { fontSize: 11.5, fontWeight: '800', fontFamily: MONO_FONT, color: COLORS.deepOnyx },
  resetBtn: { minHeight: 44, flexDirection: 'row', ...CENTER, gap: 8, backgroundColor: COLORS.canvasWhite, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: COLORS.redSurface, paddingHorizontal: 14, paddingVertical: 10 },
  resetBtnText: { flexShrink: 1, fontSize: 13, fontWeight: '800', color: COLORS.redSurface },
  doneBar: { padding: 12, borderTopWidth: 1, borderTopColor: PAPER.kraftDark },
});

export default KeybindingSheet;
