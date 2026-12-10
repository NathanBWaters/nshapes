/**
 * Global Tap-Anywhere Fighter Buddy EVO Counter Explainer (`EvoCounterExplainer.tsx`).
 *
 * Mount `<EvoCounterExplainerProvider>` once at the root (`app/_layout.tsx`).
 * Tapping any `[✦ EVO]` icon pill anywhere in the game (Armory, Camp, Draft,
 * WeaponExplainer, Fight HUD, HudInspector, Field Guide, Title Screen) pops up
 * your equipped Fighter buddy explaining the shared battle Evolution Counter —
 * automatically pausing the fight clock mid-battle and showing your live count
 * + visual 4-tier growth ladder (zero `^` symbols!).
 */
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import { EvoGlyph, EvoInlinePill, EVO_ACCENT, EVO_ACCENT_DARK, EVO_CREAM, EVO_GOLD } from '@/components/EvoBadge';
import { LivingBreath } from '@/adventure/components/CompanionBubble';
import { Btn, INK, PopIn } from '@/adventure/components/ui';
import { buildEvoGrowthPreview } from '@/adventure/data/evoScaling';
import { PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { WEB_TEXT_PRETTY } from '@/utils/webStyle';
import type { CharacterName } from '@/types';

export interface EvoExplainerFightContext {
  fighter: CharacterName;
  evoCounter: number;
  onPause?: () => void;
  onResume?: () => void;
}

export interface OpenEvoExplainerOptions {
  fighter?: CharacterName;
  evoCounter?: number;
  /** First-time in-battle ignition tutorial framing */
  firstTime?: boolean;
  /** Optional evolution name that just triggered */
  triggeredEvoName?: string;
}

interface EvoExplainerContextValue {
  openEvoExplainer: (opts?: OpenEvoExplainerOptions) => void;
  closeEvoExplainer: () => void;
  registerFightContext: (ctx: EvoExplainerFightContext | null) => void;
  setActiveFighter: (fighter: CharacterName) => void;
}

const NOOP = () => {};

const EvoExplainerContext = createContext<EvoExplainerContextValue>({
  openEvoExplainer: NOOP,
  closeEvoExplainer: NOOP,
  registerFightContext: NOOP,
  setActiveFighter: NOOP,
});

export const useEvoCounterExplainer = () => useContext(EvoExplainerContext);

/**
 * Reusable Fighter Buddy EVO Counter Speech-Bubble Modal.
 * Used both by the global tap-anywhere provider AND directly if needed.
 */
export const EvoBuddyExplainerModal: React.FC<{
  visible: boolean;
  fighter: CharacterName;
  evoCounter?: number;
  firstTime?: boolean;
  triggeredEvoName?: string;
  onClose: () => void;
}> = ({
  visible,
  fighter,
  evoCounter,
  firstTime = false,
  triggeredEvoName,
  onClose,
}) => {
  const textScale = useTextScale();
  const inFight = evoCounter !== undefined;
  const rows = useMemo(() => buildEvoGrowthPreview(evoCounter), [evoCounter]);

  if (!visible) return null;

  const heading = firstTime
    ? triggeredEvoName
      ? `${triggeredEvoName} Awakened!`
      : 'Your First Evolution!'
    : "That's the EVO Counter!";

  const buddyLine = firstTime
    ? 'Whoa — every evolution you pull off raises your EVO Counter by +1 for this battle! Other evolutions pull from it to scale way higher.'
    : 'Oh, that’s the EVO Counter! Every time you pull off an evolution during a battle, it goes up by +1 — supercharging all your other evolutions.';

  const ruleSubLine =
    'It starts at 0 at the beginning of every battle, belongs just to you, and has no cap on how high it can climb.';

  return (
    <MotionModal
      visible={visible}
      interactive={visible}
      transparent
      onRequestClose={onClose}
    >
      <View style={st.backdrop}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
          accessibilityLabel="Close EVO Counter explanation"
        />
        <PopIn origin="top" style={st.cardWrap}>
          <View style={st.card} testID="evo-explainer-modal">
            {/* Header with breathing Fighter Buddy + Speech Bubble */}
            <View style={st.buddyRow}>
              <LivingBreath seedKey={`evo-buddy:${fighter}`} size={68} amplitude={0.03}>
                <View style={st.avatarFrame}>
                  <FighterAvatar character={fighter} size={62} mood="victory" framed={false} />
                </View>
              </LivingBreath>
              <View style={st.speechBubble}>
                <View style={st.eyebrowRow}>
                  <View style={st.miniBadge}>
                    <EvoGlyph size={11} />
                    <Text style={st.miniBadgeText} allowFontScaling={false}>EVO COUNTER</Text>
                  </View>
                  {inFight && (
                    <View style={st.liveCountPill} testID="evo-explainer-live-count">
                      <Text style={st.liveCountText} allowFontScaling={false}>
                        Now: {evoCounter}
                      </Text>
                    </View>
                  )}
                </View>
                <Text style={[st.title, { fontSize: scaleText(17, textScale) }]}>{heading}</Text>
                <Text style={[st.body, WEB_TEXT_PRETTY, { fontSize: scaleText(13.5, textScale) }]}>
                  {buddyLine}
                </Text>
              </View>
            </View>

            <ScrollView
              style={st.scroll}
              contentContainerStyle={st.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              <Text style={[st.subNote, WEB_TEXT_PRETTY, { fontSize: scaleText(12.5, textScale) }]}>
                {ruleSubLine}
              </Text>

              {/* Visual 4-Tier Escalation Ladder (zero `^` symbols!) */}
              <View style={st.tableCard}>
                <View style={st.tableHead}>
                  <Text style={[st.tableHeadTitle, { flex: 1.5 }]}>How evolutions scale</Text>
                  <Text style={st.tableHeadNum}>At 1</Text>
                  <Text style={st.tableHeadNum}>At 3</Text>
                  <Text style={st.tableHeadNum}>At 5</Text>
                  {inFight && <Text style={[st.tableHeadNum, st.tableHeadLive]}>Now</Text>}
                </View>
                {rows.map(r => (
                  <View key={r.label} style={[st.tableRow, r.tier === 4 && st.tableRowApex]}>
                    <View style={st.formulaCol}>
                      <Text style={st.tierLabel}>{r.label}</Text>
                      <View style={st.formulaInline}>
                        {r.formulaText.split('{evo}').map((chunk, i, arr) => (
                          <React.Fragment key={i}>
                            {chunk.length > 0 && <Text style={st.formulaText}>{chunk}</Text>}
                            {i < arr.length - 1 && <EvoInlinePill compact />}
                          </React.Fragment>
                        ))}
                      </View>
                    </View>
                    <Text style={st.cellNum}>{r.at1}</Text>
                    <Text style={st.cellNum}>{r.at3}</Text>
                    <Text style={[st.cellNum, r.tier >= 3 && st.cellHot]}>{r.at5}</Text>
                    {inFight && (
                      <Text style={[st.cellNum, st.cellLive]} allowFontScaling={false}>
                        {r.atLive}
                      </Text>
                    )}
                  </View>
                ))}
              </View>

              <Text style={[st.tipLine, WEB_TEXT_PRETTY, { fontSize: scaleText(12, textScale) }]}>
                Tip: Harder evolutions unlock squared, cubed, and doubling multipliers — and anti-Evo builds can even cash in your EVO Counter for huge Coins, Hearts, or Board-Slot Power!
              </Text>
            </ScrollView>

            <View style={st.footer}>
              <Btn
                testID="evo-explainer-close"
                label={firstTime ? 'Got it — keep matching!' : 'Got it!'}
                onPress={onClose}
                variant="primary"
              />
            </View>
          </View>
        </PopIn>
      </View>
    </MotionModal>
  );
};

export const EvoCounterExplainerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const fightCtxRef = useRef<EvoExplainerFightContext | null>(null);
  const activeFighterRef = useRef<CharacterName>('Orange Tabby');
  const [modalState, setModalState] = useState<{
    visible: boolean;
    fighter: CharacterName;
    evoCounter?: number;
    firstTime?: boolean;
    triggeredEvoName?: string;
    pausedFight: boolean;
  }>({
    visible: false,
    fighter: 'Orange Tabby',
    pausedFight: false,
  });

  const registerFightContext = useCallback((ctx: EvoExplainerFightContext | null) => {
    fightCtxRef.current = ctx;
    if (ctx?.fighter) {
      activeFighterRef.current = ctx.fighter;
    }
  }, []);

  const setActiveFighter = useCallback((fighter: CharacterName) => {
    activeFighterRef.current = fighter;
  }, []);

  const openEvoExplainer = useCallback((opts?: OpenEvoExplainerOptions) => {
    const fc = fightCtxRef.current;
    const fighter = opts?.fighter ?? fc?.fighter ?? activeFighterRef.current;
    const evoCounter = opts?.evoCounter !== undefined ? opts.evoCounter : fc?.evoCounter;
    let pausedFight = false;
    if (fc?.onPause) {
      fc.onPause();
      pausedFight = true;
    }
    setModalState({
      visible: true,
      fighter,
      evoCounter,
      firstTime: opts?.firstTime,
      triggeredEvoName: opts?.triggeredEvoName,
      pausedFight,
    });
  }, []);

  const closeEvoExplainer = useCallback(() => {
    setModalState(prev => {
      if (prev.pausedFight) {
        fightCtxRef.current?.onResume?.();
      }
      return { ...prev, visible: false, pausedFight: false };
    });
  }, []);

  const value = useMemo<EvoExplainerContextValue>(
    () => ({
      openEvoExplainer,
      closeEvoExplainer,
      registerFightContext,
      setActiveFighter,
    }),
    [openEvoExplainer, closeEvoExplainer, registerFightContext, setActiveFighter]
  );

  return (
    <EvoExplainerContext.Provider value={value}>
      {children}
      <EvoBuddyExplainerModal
        visible={modalState.visible}
        fighter={modalState.fighter}
        evoCounter={modalState.evoCounter}
        firstTime={modalState.firstTime}
        triggeredEvoName={modalState.triggeredEvoName}
        onClose={closeEvoExplainer}
      />
    </EvoExplainerContext.Provider>
  );
};

const st = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  cardWrap: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '88%',
  },
  card: {
    backgroundColor: PAPER.cream,
    borderRadius: RADIUS.sheet,
    borderWidth: 2,
    borderColor: INK,
    padding: 14,
    gap: 10,
    ...PAPER_SHADOW.lg,
  },
  buddyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  avatarFrame: {
    width: 68,
    height: 68,
    borderRadius: 16,
    backgroundColor: '#FFEDD5',
    borderWidth: 2,
    borderColor: EVO_ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  speechBubble: {
    flex: 1,
    backgroundColor: '#FFFDF7',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#E7D7BE',
    padding: 10,
    gap: 4,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    flexWrap: 'wrap',
  },
  miniBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: EVO_ACCENT,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  miniBadgeText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: EVO_CREAM,
    letterSpacing: 0.5,
  },
  liveCountPill: {
    backgroundColor: EVO_GOLD,
    borderWidth: 1,
    borderColor: EVO_ACCENT_DARK,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  liveCountText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: EVO_ACCENT_DARK,
  },
  title: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: INK,
  },
  body: {
    color: '#374151',
    lineHeight: 19,
    fontWeight: '600',
  },
  scroll: {
    maxHeight: 320,
  },
  scrollContent: {
    gap: 10,
  },
  subNote: {
    color: '#57534E',
    lineHeight: 18,
    fontWeight: '600',
  },
  tableCard: {
    backgroundColor: '#FFFDF7',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#E7D7BE',
    padding: 9,
    gap: 6,
  },
  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#E7D7BE',
  },
  tableHeadTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#78716C',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  tableHeadNum: {
    width: 44,
    textAlign: 'right',
    fontSize: 11,
    fontWeight: '800',
    color: '#78716C',
    textTransform: 'uppercase',
  },
  tableHeadLive: {
    color: EVO_ACCENT,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 3,
    borderRadius: 8,
  },
  tableRowApex: {
    backgroundColor: '#FFF7ED',
    paddingHorizontal: 4,
    marginHorizontal: -4,
  },
  formulaCol: {
    flex: 1.5,
    gap: 2,
  },
  tierLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#78716C',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  formulaInline: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 1,
  },
  formulaText: {
    fontSize: 12,
    fontWeight: '800',
    color: INK,
  },
  cellNum: {
    width: 44,
    textAlign: 'right',
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: '#44403C',
  },
  cellHot: {
    color: EVO_ACCENT,
    fontWeight: '900',
  },
  cellLive: {
    color: EVO_ACCENT_DARK,
    fontWeight: '900',
  },
  tipLine: {
    color: '#78716C',
    lineHeight: 17,
    fontWeight: '600',
  },
  footer: {
    paddingTop: 2,
  },
});
