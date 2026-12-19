/**
 * Global Tap-Anywhere Fighter Buddy EVO Counter Explainer (`EvoCounterExplainer.tsx`).
 */
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { EvoGlyph, EvoInlinePill, EVO_ACCENT, EVO_ACCENT_DARK, EVO_CREAM, EVO_GOLD } from '@/components/EvoBadge';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { LivingBreath } from '@/adventure/components/CompanionBubble';
import { Btn, INK } from '@/adventure/components/ui';
import { buildEvoGrowthPreview } from '@/adventure/data/evoScaling';
import { PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { WEB_TEXT_PRETTY } from '@/utils/webStyle';
import type { CharacterName } from '@/types';
import { CENTER, ROW, ROW_BETWEEN, paperBox } from './armoryHudShared';

export interface EvoExplainerFightContext {
  fighter: CharacterName; evoCounter: number; onPause?: () => void; onResume?: () => void;
}
export interface OpenEvoExplainerOptions {
  fighter?: CharacterName; evoCounter?: number; firstTime?: boolean; triggeredEvoName?: string;
}
interface EvoExplainerContextValue {
  openEvoExplainer: (opts?: OpenEvoExplainerOptions) => void;
  closeEvoExplainer: () => void;
  registerFightContext: (ctx: EvoExplainerFightContext | null) => void;
  setActiveFighter: (fighter: CharacterName) => void;
}

const NOOP = () => {};
const PLAIN_GROWTH_LABELS: Record<string, string> = {
  Squared: 'Surging',
  Cubed: 'Skyrocketing',
  Doubles: 'Doubling',
};
const EvoExplainerContext = createContext<EvoExplainerContextValue>({
  openEvoExplainer: NOOP, closeEvoExplainer: NOOP, registerFightContext: NOOP, setActiveFighter: NOOP,
});
export const useEvoCounterExplainer = () => useContext(EvoExplainerContext);

export const EvoBuddyExplainerModal: React.FC<{
  visible: boolean; fighter: CharacterName; evoCounter?: number; firstTime?: boolean; triggeredEvoName?: string; onClose: () => void;
}> = ({ visible, fighter, evoCounter, firstTime = false, triggeredEvoName, onClose }) => {
  const textScale = useTextScale();
  const modal = useModalMotion(visible, { travelY: 18 });
  const inFight = evoCounter !== undefined;
  const rows = useMemo(() => buildEvoGrowthPreview(evoCounter), [evoCounter]);
  useKeyboardNav({ enabled: visible, priority: KEY_PRIORITY.OVERLAY, onConfirm: onClose, onCancel: onClose });
  useAndroidBackHandler(() => { onClose(); return true; }, visible);
  if (!modal.rendered) return null;

  const heading = firstTime ? (triggeredEvoName ? `${triggeredEvoName} Awakened!` : 'Your First Evolution!') : "That's the Evolution Counter!";
  const buddyLine = firstTime
    ? 'Whoa — every evolution you trigger raises your Evolution Counter by +1 for this battle! Other evolutions use it to grow way stronger.'
    : 'Oh, that’s the Evolution Counter! Every time you trigger an evolution during a battle, it goes up by +1 — supercharging all your other evolutions.';
  const scaled11 = scaleText(11, textScale);
  const scaled12 = scaleText(12, textScale);
  const live = visible && !modal.closing;

  return (
    <MotionModal visible={modal.rendered} interactive={live} transparent onRequestClose={onClose}>
      <View style={st.backdrop} pointerEvents={modal.closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdropScrim, modal.backdropStyle]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close Evolution Counter explanation" />
        <Animated.View style={[st.cardWrap, modal.panelStyle]}>
          <View style={st.card} testID="evo-explainer-modal">
            <Animated.View style={[st.cardBody, modal.contentStyle]}>
              <View style={st.buddyRow}>
                <LivingBreath seedKey={`evo-buddy:${fighter}`} size={68} amplitude={0.03} active={live}>
                  <View style={st.avatarFrame}><FighterAvatar character={fighter} size={62} mood="victory" framed={false} animate={live} /></View>
                </LivingBreath>
                <View style={st.speechBubble}>
                  <View style={st.eyebrowRow}>
                    <View style={st.miniBadge}><EvoGlyph size={11} /><Text style={[st.miniBadgeText, { fontSize: scaled11 }]}>EVO COUNTER</Text></View>
                    {inFight && <View style={st.liveCountPill} testID="evo-explainer-live-count"><Text style={[st.liveCountText, { fontSize: scaled11 }]}>Now: {evoCounter}</Text></View>}
                  </View>
                  <Text style={[st.title, { fontSize: scaleText(17, textScale) }]}>{heading}</Text>
                  <Text style={[st.body, WEB_TEXT_PRETTY, { fontSize: scaleText(13.5, textScale) }]}>{buddyLine}</Text>
                </View>
              </View>
              <ScrollView style={st.scroll} contentContainerStyle={st.scrollContent} showsVerticalScrollIndicator={false}>
                <Text style={[st.subNote, WEB_TEXT_PRETTY, { fontSize: scaleText(12.5, textScale) }]}>
                  It starts at 0 at the beginning of every battle, belongs just to you, and has no cap on how high it can climb.
                </Text>
                <View style={st.tableCard}>
                  <View style={st.tableHead}>
                    <Text style={[st.tableHeadTitle, { flex: 1.5, fontSize: scaled11 }]}>How evolutions scale</Text>
                    <Text style={[st.tableHeadNum, { fontSize: scaled11 }]}>At 1</Text>
                    <Text style={[st.tableHeadNum, { fontSize: scaled11 }]}>At 3</Text>
                    <Text style={[st.tableHeadNum, { fontSize: scaled11 }]}>At 5</Text>
                    {inFight && <Text style={[st.tableHeadNum, st.tableHeadLive, { fontSize: scaled11 }]}>Now</Text>}
                  </View>
                  {rows.map(r => (
                    <View key={r.label} style={[st.tableRow, r.tier === 4 && st.tableRowApex]}>
                      <View style={st.formulaCol}>
                        <Text style={[st.tierLabel, { fontSize: scaled11 }]}>{PLAIN_GROWTH_LABELS[r.label] ?? r.label}</Text>
                        <View style={st.formulaInline}>
                          {r.formulaText.split('{evo}').map((chunk, i, arr) => (
                            <React.Fragment key={i}>
                              {chunk.length > 0 && <Text style={[st.formulaText, { fontSize: scaled12 }]}>{chunk}</Text>}
                              {i < arr.length - 1 && <EvoInlinePill compact />}
                            </React.Fragment>
                          ))}
                        </View>
                      </View>
                      <Text style={[st.cellNum, { fontSize: scaled12 }]}>{r.at1}</Text>
                      <Text style={[st.cellNum, { fontSize: scaled12 }]}>{r.at3}</Text>
                      <Text style={[st.cellNum, r.tier >= 3 && st.cellHot, { fontSize: scaled12 }]}>{r.at5}</Text>
                      {inFight && <Text style={[st.cellNum, st.cellLive, { fontSize: scaled12 }]}>{r.atLive}</Text>}
                    </View>
                  ))}
                </View>
                <Text style={[st.tipLine, WEB_TEXT_PRETTY, { fontSize: scaled12 }]}>
                  Tip: Harder evolutions grow much faster as your counter climbs — and some special evolutions can even cash in your counter for bonus Coins, Hearts, or stronger board spots!
                </Text>
              </ScrollView>
              <View style={st.footer}>
                <Btn testID="evo-explainer-close" label={firstTime ? 'Got it — keep matching!' : 'Got it!'} onPress={onClose} variant="primary" />
              </View>
            </Animated.View>
          </View>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

export const EvoCounterExplainerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const fightCtxRef = useRef<EvoExplainerFightContext | null>(null);
  const activeFighterRef = useRef<CharacterName>('Orange Tabby');
  const [modalState, setModalState] = useState<{
    visible: boolean; fighter: CharacterName; evoCounter?: number; firstTime?: boolean; triggeredEvoName?: string; pausedFight: boolean;
  }>({ visible: false, fighter: 'Orange Tabby', pausedFight: false });

  const registerFightContext = useCallback((ctx: EvoExplainerFightContext | null) => {
    fightCtxRef.current = ctx;
    if (ctx?.fighter) activeFighterRef.current = ctx.fighter;
  }, []);
  const setActiveFighter = useCallback((fighter: CharacterName) => { activeFighterRef.current = fighter; }, []);
  const openEvoExplainer = useCallback((opts?: OpenEvoExplainerOptions) => {
    const fc = fightCtxRef.current;
    let pausedFight = false;
    if (fc?.onPause) { fc.onPause(); pausedFight = true; }
    setModalState({
      visible: true, fighter: opts?.fighter ?? fc?.fighter ?? activeFighterRef.current,
      evoCounter: opts?.evoCounter !== undefined ? opts.evoCounter : fc?.evoCounter,
      firstTime: opts?.firstTime, triggeredEvoName: opts?.triggeredEvoName, pausedFight,
    });
  }, []);
  const closeEvoExplainer = useCallback(() => {
    setModalState(prev => { if (prev.pausedFight) fightCtxRef.current?.onResume?.(); return { ...prev, visible: false, pausedFight: false }; });
  }, []);

  const value = useMemo<EvoExplainerContextValue>(
    () => ({ openEvoExplainer, closeEvoExplainer, registerFightContext, setActiveFighter }),
    [openEvoExplainer, closeEvoExplainer, registerFightContext, setActiveFighter]
  );

  return (
    <EvoExplainerContext.Provider value={value}>
      {children}
      <EvoBuddyExplainerModal visible={modalState.visible} fighter={modalState.fighter} evoCounter={modalState.evoCounter} firstTime={modalState.firstTime} triggeredEvoName={modalState.triggeredEvoName} onClose={closeEvoExplainer} />
    </EvoExplainerContext.Provider>
  );
};

const st = StyleSheet.create({
  backdrop: { ...CENTER, flex: 1, padding: 16 },
  backdropScrim: { backgroundColor: 'rgba(15, 23, 42, 0.62)' },
  cardWrap: { width: '100%', maxWidth: 420, maxHeight: '88%' },
  card: { backgroundColor: PAPER.cream, borderRadius: RADIUS.sheet, borderWidth: 2, borderColor: INK, padding: 14, ...PAPER_SHADOW.lg },
  cardBody: { gap: 10 },
  buddyRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  avatarFrame: { ...CENTER, width: 68, height: 68, borderRadius: 16, backgroundColor: '#FFEDD5', borderWidth: 2, borderColor: EVO_ACCENT, overflow: 'hidden' },
  speechBubble: paperBox('#FFFDF7', '#E7D7BE', 14, { flex: 1, padding: 10, gap: 4 }),
  eyebrowRow: { ...ROW_BETWEEN, gap: 6, flexWrap: 'wrap' },
  miniBadge: { ...ROW, gap: 4, backgroundColor: EVO_ACCENT, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  miniBadgeText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: EVO_CREAM, letterSpacing: 0.5 },
  liveCountPill: { backgroundColor: EVO_GOLD, borderWidth: 1, borderColor: EVO_ACCENT_DARK, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  liveCountText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: EVO_ACCENT_DARK },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  body: { color: '#374151', lineHeight: 19, fontWeight: '600' },
  scroll: { maxHeight: 320 }, scrollContent: { gap: 10 },
  subNote: { color: '#57534E', lineHeight: 18, fontWeight: '600' },
  tableCard: paperBox('#FFFDF7', '#E7D7BE', 12, { padding: 9, gap: 6 }),
  tableHead: { ...ROW, paddingBottom: 4, borderBottomWidth: 1, borderBottomColor: '#E7D7BE' },
  tableHeadTitle: { fontSize: 11, fontWeight: '800', color: '#78716C', textTransform: 'uppercase', letterSpacing: 0.4 },
  tableHeadNum: { width: 44, textAlign: 'right', fontSize: 11, fontWeight: '800', color: '#78716C', textTransform: 'uppercase' },
  tableHeadLive: { color: EVO_ACCENT },
  tableRow: { ...ROW, paddingVertical: 3, borderRadius: 8 },
  tableRowApex: { backgroundColor: '#FFF7ED', paddingHorizontal: 4, marginHorizontal: -4 },
  formulaCol: { flex: 1.5, gap: 2 },
  tierLabel: { fontSize: 11, fontWeight: '800', color: '#78716C', textTransform: 'uppercase', letterSpacing: 0.4 },
  formulaInline: { ...ROW, flexWrap: 'wrap', gap: 1 },
  formulaText: { fontSize: 12, fontWeight: '800', color: INK },
  cellNum: { width: 44, textAlign: 'right', fontFamily: MONO_FONT, fontSize: 12, fontWeight: '700', color: '#44403C' },
  cellHot: { color: EVO_ACCENT, fontWeight: '900' },
  cellLive: { color: EVO_ACCENT_DARK, fontWeight: '900' },
  tipLine: { color: '#78716C', lineHeight: 17, fontWeight: '600' },
  footer: { paddingTop: 2 },
});
