/**
 * Visual Desktop Keyboard & Keybinding Configuration Sheet (Sakurai Ep. #195).
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { AnimatedDisclosure, TactilePressable } from '@/adventure/components/ui';
import { COLORS, PAPER, RADIUS } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS } from '@/utils/motion';
import { playSound } from '@/utils/sounds';
import { triggerHaptic } from '@/utils/haptics';
import {
  CARD_SLOT_ACTIONS, formatActionKeys, formatKeyLabel, getDuplicateKeyMap, KEY_ACTION_META,
  KeybindingsStorage, useKeybindings, type KeyAction, type KeybindingPresetId,
} from '@/utils/keybindings';
import { useAppActive } from '@/hooks/useAppActive';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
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
const NAVIGATION_ACTIONS: readonly KeyAction[] = ['nav_up', 'nav_down', 'nav_left', 'nav_right'];
const DIAGRAM_SLOTS = CARD_SLOT_ACTIONS;
const PRESET_OPTIONS: readonly { id: KeybindingPresetId; label: string; hint: string }[] = [
  { id: 'standard', label: 'Combined', hint: '1-9 & QWE' },
  { id: 'numeric', label: 'Numeric', hint: '1-9 / 0 / - / =' },
  { id: 'spatial', label: 'Spatial', hint: 'QWE / RTY + I/O/J' },
];
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

const KeybindingSheet: React.FC<KeybindingSheetProps> = ({ visible, onClose, profileId = 'default' }) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const { height: winH } = useWindowDimensions();
  const textScale = useTextScale();
  const maxInnerSheetH = Math.max(260, Math.floor((winH - insets.top - insets.bottom - 20) * 0.92) - 22);
  const bindings = useKeybindings(profileId);
  const [listeningAction, setListeningAction] = useState<KeyAction | null>(null);
  const [bindMode, setBindMode] = useState<'replace' | 'add'>('replace');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const lastListeningRef = useRef<KeyAction | null>(null);
  const lastStatusRef = useRef<string | null>(null);
  if (listeningAction) lastListeningRef.current = listeningAction;
  if (statusMessage) lastStatusRef.current = statusMessage;

  const listenPulse = useSharedValue(0);
  const shouldPulse = visible && listeningAction !== null && appActive && !reducedMotion;

  useEffect(() => {
    if (!shouldPulse) {
      cancelAnimation(listenPulse);
      listenPulse.value = 0;
      return;
    }
    listenPulse.value = 0;
    listenPulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: MS.panel, easing: EASE.drift }),
        withTiming(0, { duration: MS.panel, easing: EASE.drift }),
      ),
      -1,
    );
    return () => cancelAnimation(listenPulse);
  }, [shouldPulse, listenPulse]);

  const listenPulseStyle = useAnimatedStyle(() => ({
    opacity: 1 - listenPulse.value * 0.18,
    transform: [{ scale: 1 + listenPulse.value * 0.03 }],
  }));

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
  const handleUnbindAction = useCallback((action: KeyAction) => {
    const meta = KEY_ACTION_META[action];
    KeybindingsStorage.unbindAction(action, profileId);
    setListeningAction(prev => (prev === action ? null : prev));
    setStatusMessage(`Unbound ${meta.shortLabel}.`);
    triggerHaptic('light');
    playSound('click');
  }, [profileId]);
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
                <TactilePressable testID="keybinding-close" onPress={handleClose} accessibilityRole="button"
                  pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                  accessibilityLabel="Close Keyboard Controls" style={styles.closeButton}>
                  <Image source={NB3_BATTLE_UI_ASSETS.briefingCloseBtn} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: 36, height: 36 }} />
                </TactilePressable>
              } />

            <Animated.View style={[{ flexShrink: 1, minHeight: 0 }, contentStyle]}>
              <AnimatedDisclosure visible={listeningAction !== null}>
                {(() => {
                  const shownAction = listeningAction ?? lastListeningRef.current;
                  if (!shownAction) return null;
                  return (
                    <View style={styles.listeningBanner} testID="keybinding-listening-banner">
                      <View style={styles.flexCol}>
                        <Text style={[styles.listeningTitle, { fontSize: scaleText(13, textScale) }]}>Press any key for {KEY_ACTION_META[shownAction].label}</Text>
                        <Text style={[styles.listeningSub, { fontSize: scaleText(11, textScale) }]}>
                          {bindMode === 'add' ? 'Adding a secondary key (existing keys stay bound).' : 'Replaces current key. Duplicate bindings across actions are allowed.'}
                        </Text>
                      </View>
                      <View style={styles.listeningBtns}>
                        {(bindings[shownAction]?.length ?? 0) > 0 && (
                          <TactilePressable testID="keybinding-unbind-listening" onPress={() => handleUnbindAction(shownAction)}
                            pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                            accessibilityRole="button" accessibilityLabel={`Unbind ${KEY_ACTION_META[shownAction].label}`}
                            style={styles.unbindListenBtn}>
                            <Text style={[styles.unbindListenText, { fontSize: scaleText(11.5, textScale) }]}>Unbind</Text>
                          </TactilePressable>
                        )}
                        <TactilePressable testID="keybinding-cancel-listen" onPress={() => setListeningAction(null)}
                          pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                          accessibilityRole="button" style={styles.cancelListenBtn}>
                          <Text style={[styles.cancelListenText, { fontSize: scaleText(12, textScale) }]}>Cancel</Text>
                        </TactilePressable>
                      </View>
                    </View>
                  );
                })()}
              </AnimatedDisclosure>
              <AnimatedDisclosure visible={Boolean(statusMessage && !listeningAction)}>
                <View style={styles.statusBanner} testID="keybinding-status">
                  <Text style={[styles.statusText, { fontSize: scaleText(12, textScale) }]}>{statusMessage ?? lastStatusRef.current}</Text>
                </View>
              </AnimatedDisclosure>

              <ScrollView style={styles.scrollArea} contentContainerStyle={styles.content} bounces={false}>
                <View style={styles.sectionBox} testID="keybinding-visual-diagram">
                  <NineSlicePlate source={NB3_HUB_ASSETS.cardCream} slice={NB3_HUB_SLICES.cardCream.slice} edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }} />
                  <View style={styles.sectionHeadRow}>
                    <Text style={[styles.sectionTitle, { fontSize: scaleText(11, textScale) }]}>BOARD KEYMAP DIAGRAM (#1–#18)</Text>
                    <Text style={[styles.sectionHint, { fontSize: scaleText(11, textScale) }]}>Tap any card slot to rebind</Text>
                  </View>
                  <View style={styles.diagramGrid}>
                    {DIAGRAM_SLOTS.map((slotAction, idx) => {
                      const active = listeningAction === slotAction;
                      const shared = hasSharedKeysForAction(slotAction);
                      const keys = bindings[slotAction] ?? [];
                      return (
                        <Animated.View key={slotAction} style={[styles.diagramCellWrap, active ? listenPulseStyle : undefined]}>
                          <TactilePressable testID={`keybinding-diagram-${slotAction}`}
                            pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                            onPress={() => tapAction(() => { setStatusMessage(null); setListeningAction(p => (p === slotAction ? null : slotAction)); })}
                            accessibilityRole="button" accessibilityLabel={`Rebind Card ${idx + 1}: currently ${formatActionKeys(keys)}`}
                            style={[styles.diagramCell, active && styles.listeningCell, shared && !active && styles.diagramCellShared]}>
                            <Text style={[styles.diagramSlotNum, { fontSize: scaleText(11, textScale) }]}>#{idx + 1}</Text>
                            <Text style={[styles.diagramKeyText, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>{active ? 'PRESS...' : formatActionKeys(keys)}</Text>
                          </TactilePressable>
                        </Animated.View>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.quickTools}>
                  <View style={styles.modeRow}>
                    {([['replace', 'Replace Key'], ['add', 'Add Extra Key']] as const).map(([mode, label]) => (
                      <TactilePressable key={mode} testID={`keybinding-mode-${mode}`} onPress={() => setBindMode(mode)}
                        pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                        accessibilityRole="button" accessibilityState={{ selected: bindMode === mode }}
                        style={[styles.modePill, bindMode === mode && styles.modePillActive]}>
                        <Text style={[styles.modePillText, { fontSize: scaleText(12, textScale) }, bindMode === mode && styles.modePillTextActive]}>{label}</Text>
                      </TactilePressable>
                    ))}
                  </View>
                  <TactilePressable testID="keybinding-swap-confirm-cancel" accessibilityRole="button"
                    pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY} style={styles.swapBtn}
                    onPress={() => tapAction(() => {
                      const next = KeybindingsStorage.swapConfirmCancel(profileId);
                      setListeningAction(null);
                      setStatusMessage(`Swapped Confirm (${formatActionKeys(next.confirm)}) and Back (${formatActionKeys(next.cancel)}).`);
                    })}>
                    <Icon name="lorc/cycle" size={16} color={COLORS.deepOnyx} noShadow />
                    <Text style={[styles.swapBtnText, { fontSize: scaleText(12, textScale) }]}>
                      Swap Confirm ({formatActionKeys(bindings.confirm)}) / Back ({formatActionKeys(bindings.cancel)})
                    </Text>
                  </TactilePressable>
                  <View style={styles.presetRow}>
                    {PRESET_OPTIONS.map(p => (
                      <TactilePressable key={p.id} testID={`keybinding-preset-${p.id}`} accessibilityRole="button"
                        pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY} style={styles.presetBtn}
                        onPress={() => tapAction(() => {
                          KeybindingsStorage.applyPreset(p.id, profileId);
                          setListeningAction(null);
                          setStatusMessage(`Applied ${p.label} keyboard layout.`);
                        })}>
                        <Text style={[styles.presetTitle, { fontSize: scaleText(12, textScale) }]}>{p.label}</Text>
                        <Text style={[styles.presetHint, { fontSize: scaleText(11, textScale) }]}>{p.hint}</Text>
                      </TactilePressable>
                    ))}
                  </View>
                </View>

                <View style={styles.sectionBox}>
                  <NineSlicePlate source={NB3_HUB_ASSETS.cardCream} slice={NB3_HUB_SLICES.cardCream.slice} edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }} />
                  <Text style={[styles.sectionTitle, { fontSize: scaleText(11, textScale) }]}>MENU &amp; BATTLE ACTIONS</Text>
                  {PRIMARY_ACTIONS.map(action => {
                    const meta = KEY_ACTION_META[action];
                    const active = listeningAction === action;
                    const shared = hasSharedKeysForAction(action);
                    const keys = bindings[action] ?? [];
                    return (
                      <View key={action} style={styles.actionRow}>
                        <View style={styles.flexCol}>
                          <View style={styles.actionNameRow}>
                            <Text style={[styles.actionLabel, { fontSize: scaleText(13.5, textScale) }]}>{meta.label}</Text>
                            {shared && <View style={styles.sharedBadge} testID={`keybinding-shared-${action}`}><Text style={[styles.sharedBadgeText, { fontSize: scaleText(11, textScale) }]}>SHARED</Text></View>}
                          </View>
                          <Text style={[styles.actionDesc, { fontSize: scaleText(11.5, textScale) }]}>{meta.description}</Text>
                        </View>
                        <View style={styles.actionBtnsCol}>
                          <Animated.View style={active ? listenPulseStyle : undefined}>
                            <TactilePressable testID={`keybinding-action-${action}`} accessibilityRole="button"
                              pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                              accessibilityLabel={`Bind ${meta.label}, currently ${formatActionKeys(keys)}`}
                              onPress={() => tapAction(() => { setStatusMessage(null); setListeningAction(p => (p === action ? null : action)); })}
                              style={[styles.keycapBtn, active && styles.listeningCell]}>
                              <Text style={[styles.keycapText, { fontSize: scaleText(11.5, textScale) }]}>{active ? 'PRESS KEY' : formatActionKeys(keys)}</Text>
                            </TactilePressable>
                          </Animated.View>
                          {keys.length > 0 && (
                            <TouchableOpacity testID={`keybinding-unbind-${action}`} accessibilityRole="button"
                              accessibilityLabel={`Unbind ${meta.label}`}
                              onPress={() => handleUnbindAction(action)}
                              style={styles.unbindSmallBtn}>
                              <Text style={[styles.unbindSmallText, { fontSize: scaleText(11, textScale) }]}>Unbind</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </View>

                <View style={styles.sectionBox} testID="keybinding-navigation-section">
                  <NineSlicePlate source={NB3_HUB_ASSETS.cardCream} slice={NB3_HUB_SLICES.cardCream.slice} edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }} />
                  <Text style={[styles.sectionTitle, { fontSize: scaleText(11, textScale) }]}>ARROW NAVIGATION</Text>
                  {NAVIGATION_ACTIONS.map(action => {
                    const meta = KEY_ACTION_META[action];
                    const active = listeningAction === action;
                    const shared = hasSharedKeysForAction(action);
                    const keys = bindings[action] ?? [];
                    return (
                      <View key={action} style={styles.actionRow}>
                        <View style={styles.flexCol}>
                          <View style={styles.actionNameRow}>
                            <Text style={[styles.actionLabel, { fontSize: scaleText(13.5, textScale) }]}>{meta.label}</Text>
                            {shared && <View style={styles.sharedBadge} testID={`keybinding-shared-${action}`}><Text style={[styles.sharedBadgeText, { fontSize: scaleText(11, textScale) }]}>SHARED</Text></View>}
                          </View>
                          <Text style={[styles.actionDesc, { fontSize: scaleText(11.5, textScale) }]}>{meta.description}</Text>
                        </View>
                        <View style={styles.actionBtnsCol}>
                          <Animated.View style={active ? listenPulseStyle : undefined}>
                            <TactilePressable testID={`keybinding-action-${action}`} accessibilityRole="button"
                              pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                              accessibilityLabel={`Bind ${meta.label}, currently ${formatActionKeys(keys)}`}
                              onPress={() => tapAction(() => { setStatusMessage(null); setListeningAction(p => (p === action ? null : action)); })}
                              style={[styles.keycapBtn, active && styles.listeningCell]}>
                              <Text style={[styles.keycapText, { fontSize: scaleText(11.5, textScale) }]}>{active ? 'PRESS KEY' : formatActionKeys(keys)}</Text>
                            </TactilePressable>
                          </Animated.View>
                          {keys.length > 0 && (
                            <TouchableOpacity testID={`keybinding-unbind-${action}`} accessibilityRole="button"
                              accessibilityLabel={`Unbind ${meta.label}`}
                              onPress={() => handleUnbindAction(action)}
                              style={styles.unbindSmallBtn}>
                              <Text style={[styles.unbindSmallText, { fontSize: scaleText(11, textScale) }]}>Unbind</Text>
                            </TouchableOpacity>
                          )}
                        </View>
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
                  <Text style={[styles.resetBtnText, { fontSize: scaleText(13, textScale) }]}>Reset Default Keybindings</Text>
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
  listeningBtns: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  unbindListenBtn: { minHeight: 44, minWidth: 60, paddingHorizontal: 10, borderRadius: RADIUS.button, backgroundColor: COLORS.canvasWhite, borderWidth: 1.5, borderColor: COLORS.redSurface, ...CENTER },
  unbindListenText: { fontSize: 11.5, fontWeight: '800', color: COLORS.redSurface },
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
  diagramCellWrap: { width: '31.5%' },
  diagramCell: { width: '100%', minHeight: 48, backgroundColor: COLORS.canvasWhite, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 3, borderColor: COLORS.slateCharcoal, padding: 6, ...CENTER, gap: 2 },
  listeningCell: { backgroundColor: COLORS.actionYellow, borderColor: COLORS.deepOnyx },
  diagramCellShared: { borderColor: COLORS.orangeSurface },
  diagramSlotNum: { fontSize: 11, fontWeight: '700', color: COLORS.slateCharcoal, opacity: 0.78 },
  diagramKeyText: { fontSize: 12, fontWeight: '800', fontFamily: MONO_FONT, color: COLORS.deepOnyx },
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
  presetHint: { fontSize: 11, fontWeight: '600', color: COLORS.slateCharcoal, opacity: 0.85, textAlign: 'center' },
  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#DFD8CC' },
  actionNameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  actionLabel: { flexShrink: 1, fontSize: 13.5, fontWeight: '800', color: COLORS.deepOnyx },
  actionDesc: { flexShrink: 1, fontSize: 11.5, fontWeight: '500', color: COLORS.slateCharcoal, marginTop: 2 },
  sharedBadge: { backgroundColor: COLORS.orangeSurface, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  sharedBadgeText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.6 },
  actionBtnsCol: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  keycapBtn: { minWidth: 88, minHeight: 44, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 6, backgroundColor: COLORS.canvasWhite, borderWidth: 1.5, borderBottomWidth: 3, borderColor: COLORS.slateCharcoal, ...CENTER },
  keycapText: { fontSize: 11.5, fontWeight: '800', fontFamily: MONO_FONT, color: COLORS.deepOnyx },
  unbindSmallBtn: { minWidth: 56, minHeight: 44, paddingHorizontal: 8, borderRadius: 6, backgroundColor: COLORS.canvasWhite, borderWidth: 1.5, borderColor: COLORS.redSurface, ...CENTER },
  unbindSmallText: { fontSize: 11, fontWeight: '800', color: COLORS.redSurface },
  resetBtn: { minHeight: 44, flexDirection: 'row', ...CENTER, gap: 8, backgroundColor: COLORS.canvasWhite, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: COLORS.redSurface, paddingHorizontal: 14, paddingVertical: 10 },
  resetBtnText: { flexShrink: 1, fontSize: 13, fontWeight: '800', color: COLORS.redSurface },
  doneBar: { padding: 12, borderTopWidth: 1, borderTopColor: PAPER.kraftDark },
});

export default KeybindingSheet;
