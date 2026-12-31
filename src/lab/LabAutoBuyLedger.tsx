/**
 * Papercraft Shopping Ledger for Shop Auto Buy (`src/lab/LabAutoBuyLedger.tsx`).
 *
 * A compact, cutesy storybook receipt slip taped directly below the Shop tools row:
 *  - Shows the hero's detected build pill (e.g. "Laser build") + running coin tally.
 *  - Places the MOST RECENT rationale right at the top so the player can glance down
 *    from the stamped card and immediately laugh/nod at *why* Auto Buy picked it.
 *  - Capped at 3 visible rows by default (`MAX_VISIBLE = 3`) with an optional toggle
 *    for longer sweeps so it never fills up an iPhone screen or overflows 320px width.
 *  - Transform + opacity animations only (`SHOP_AUTO.ledger*` tokens, full Reduced Motion).
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { CraftIcon, PaperTextureLayer, WashiTape } from '@/components/papercraft';
import { TactilePressable } from '@/components/ui';
import { PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import {
  BTN_PRESS,
  EASE,
  MS,
  SHOP_AUTO,
  reducedFadeMs,
  stayTiming,
} from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AutoBuyBuildIdentity } from './autoBuy';
import { LAB_ATTR_MAP } from './catalog';
import { LabItemArt, type LabItemInfo } from './LabItemCard';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

/** Default max rows shown so the receipt stays compact and never fills an iPhone screen. */
export const AUTO_BUY_LEDGER_MAX_VISIBLE = 3;

export interface AutoBuyLedgerEntry {
  id: string;
  kind: 'buy' | 'buy_fuse' | 'roll';
  title: string;
  note: string;
  tag: string;
  coinsSpent: number;
  item?: LabItemInfo;
  tone: 'gold' | 'free' | 'fuse' | 'roll';
}

export interface LabAutoBuyLedgerProps {
  entries: readonly AutoBuyLedgerEntry[];
  build: AutoBuyBuildIdentity;
  active: boolean;
  doneLine: string | null;
  totalSpent: number;
  boughtCount: number;
  reducedMotion: boolean;
  /** As many rows as there is room for. */
  maxVisible?: number;
  onDismiss: () => void;
}

const TAG_PALETTE: Readonly<
  Record<AutoBuyLedgerEntry['tone'], { bg: string; border: string; text: string }>
> = {
  gold: { bg: '#FEF0C7', border: '#D99B26', text: '#6A3F06' },
  free: { bg: '#DCFCE7', border: '#15803D', text: '#14532D' },
  fuse: { bg: '#EDE9FE', border: '#6D28D9', text: '#4C1D95' },
  roll: { bg: '#E0ECFF', border: '#3B82F6', text: '#1E3A8A' },
};

/**
 * Smooth entrance wrapper kept mounted across index changes (newest -> older)
 * so sliding an entry from row 0 to row 1 never unmounts/remounts the row.
 */
const LedgerRowMotion: React.FC<{
  animateEntrance: boolean;
  reducedMotion: boolean;
  children: React.ReactNode;
}> = ({ animateEntrance, reducedMotion, children }) => {
  const opacity = useSharedValue(IS_TEST || !animateEntrance ? 1 : 0);
  const ty = useSharedValue(IS_TEST || !animateEntrance || reducedMotion ? 0 : SHOP_AUTO.ledgerRowDropPx);
  const scale = useSharedValue(IS_TEST || !animateEntrance || reducedMotion ? 1 : SHOP_AUTO.ledgerRowScale);

  useEffect(() => {
    if (IS_TEST || !animateEntrance) return;
    if (reducedMotion) {
      opacity.value = 0.25;
      ty.value = 0;
      scale.value = 1;
      opacity.value = stayTiming(1, {
        duration: reducedFadeMs(SHOP_AUTO.ledgerRowMs),
        easing: EASE.ui,
      });
      return;
    }
    opacity.value = withTiming(1, { duration: SHOP_AUTO.ledgerRowMs, easing: EASE.enter });
    ty.value = withTiming(0, { duration: SHOP_AUTO.ledgerRowMs, easing: EASE.enter });
    scale.value = withTiming(1, { duration: SHOP_AUTO.ledgerRowMs, easing: EASE.enter });
    // Run once on mount of each brand-new receipt row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => {
    cancelAnimation(opacity);
    cancelAnimation(ty);
    cancelAnimation(scale);
  }, [opacity, ty, scale]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: ty.value }, { scale: scale.value }],
  }));

  return <Animated.View style={animStyle}>{children}</Animated.View>;
};

const EntryThumb: React.FC<{ entry: AutoBuyLedgerEntry; latest: boolean }> = ({ entry, latest }) => {
  const boxSize = latest ? 38 : 34;
  if (entry.item) {
    return <LabItemArt item={entry.item} size={boxSize} evolved={entry.kind === 'buy_fuse'} />;
  }
  return (
    <View
      style={[
        st.actionThumb,
        {
          width: boxSize,
          height: boxSize,
          borderRadius: Math.round(boxSize * 0.28),
          backgroundColor: '#E6EEFF',
          borderColor: '#B4C6F5',
        },
      ]}
    >
      <CraftIcon name="dice" size={latest ? 23 : 19} />
    </View>
  );
};

export const LabAutoBuyLedger: React.FC<LabAutoBuyLedgerProps> = ({
  entries,
  build,
  active,
  doneLine,
  totalSpent,
  boughtCount,
  reducedMotion,
  maxVisible = AUTO_BUY_LEDGER_MAX_VISIBLE,
  onDismiss,
}) => {
  const textScale = useTextScale();
  const [expanded, setExpanded] = useState(false);

  const openOp = useSharedValue(IS_TEST ? 1 : 0);
  const openY = useSharedValue(IS_TEST || reducedMotion ? 0 : SHOP_AUTO.ledgerOpenShiftPx);
  const openScale = useSharedValue(IS_TEST || reducedMotion ? 1 : SHOP_AUTO.ledgerOpenScale);

  useEffect(() => {
    if (IS_TEST) return;
    if (reducedMotion) {
      openOp.value = 0.25;
      openY.value = 0;
      openScale.value = 1;
      openOp.value = stayTiming(1, {
        duration: reducedFadeMs(SHOP_AUTO.ledgerOpenMs),
        easing: EASE.ui,
      });
      return;
    }
    openOp.value = withTiming(1, { duration: SHOP_AUTO.ledgerOpenMs, easing: EASE.enter });
    openY.value = withTiming(0, { duration: SHOP_AUTO.ledgerOpenMs, easing: EASE.enter });
    openScale.value = withTiming(1, { duration: SHOP_AUTO.ledgerOpenMs, easing: EASE.enter });
  }, [reducedMotion, openOp, openY, openScale]);

  useEffect(() => () => {
    cancelAnimation(openOp);
    cancelAnimation(openY);
    cancelAnimation(openScale);
  }, [openOp, openY, openScale]);

  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: openOp.value,
    transform: [{ translateY: openY.value }, { scale: openScale.value }],
  }));

  const doneOp = useSharedValue(IS_TEST ? 1 : 0);
  useEffect(() => {
    if (!doneLine || active) {
      doneOp.value = 0;
      return;
    }
    if (IS_TEST) {
      doneOp.value = 1;
      return;
    }
    doneOp.value = 0;
    doneOp.value = stayTiming(1, {
      duration: reducedMotion ? reducedFadeMs(MS.quick) : MS.quick,
      easing: EASE.ui,
    });
  }, [doneLine, active, reducedMotion, doneOp]);

  useEffect(() => () => {
    cancelAnimation(doneOp);
  }, [doneOp]);

  const doneAnimStyle = useAnimatedStyle(() => ({ opacity: doneOp.value }));

  if (entries.length === 0) return null;

  const attrMeta = LAB_ATTR_MAP[build.lane];
  const visibleEntries = expanded ? entries : entries.slice(0, maxVisible);
  const hiddenCount = Math.max(0, entries.length - maxVisible);

  return (
    <Animated.View
      testID="lab-auto-buy-ledger"
      style={[st.outer, cardAnimStyle]}
      accessible={false}
    >
      {/* Cute serrated washi tape pinning the parchment receipt right below the Auto Buy tools */}
      <WashiTape
        variant="plaid"
        angle={-2.2}
        width={62}
        height={15}
        opacity={0.92}
        style={st.tape}
      />

      <View style={st.card}>
        <PaperTextureLayer tone="cream" opacity={0.45} borderRadius={13} />

        {/* Receipt Header */}
        <View style={st.header}>
          <View style={st.headerLeft}>
            <CraftIcon name={active ? 'wand' : 'pencil'} size={17} />
            <Text
              style={[st.headerTitle, { fontSize: scaleText(13, textScale) }]}
              numberOfLines={1}
            >
              Shop Notes
            </Text>
            <View
              testID="lab-auto-buy-build-pill"
              style={[
                st.buildPill,
                { backgroundColor: attrMeta.bg, borderColor: `${attrMeta.color}55` },
              ]}
            >
              <Icon name={attrMeta.icon} size={11} color={attrMeta.color} noShadow />
              <Text
                style={[
                  st.buildPillText,
                  { color: attrMeta.color, fontSize: scaleText(11, textScale) },
                ]}
                numberOfLines={1}
              >
                {build.tag}
              </Text>
            </View>
          </View>

          <View style={st.headerRight}>
            {(boughtCount > 0 || totalSpent > 0) && (
              <View style={st.tallyPill} testID="lab-auto-buy-ledger-tally">
                <CraftIcon name="coin" size={12} />
                <Text
                  style={[st.tallyText, { fontSize: scaleText(11, textScale) }]}
                  numberOfLines={1}
                >
                  {totalSpent}
                </Text>
              </View>
            )}
            {active ? (
              <View style={st.livePill}>
                <Text style={[st.liveText, { fontSize: scaleText(10.5, textScale) }]}>
                  Picking
                </Text>
              </View>
            ) : (
              <TactilePressable
                testID="lab-auto-buy-ledger-dismiss"
                translateY={BTN_PRESS.smallTranslateY}
                onPress={onDismiss}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={st.dismissBtn}
                accessibilityRole="button"
                accessibilityLabel="Hide shop notes"
              >
                <Text style={st.dismissText}>×</Text>
              </TactilePressable>
            )}
          </View>
        </View>

        {/* Newest-first Receipt Rows */}
        <View style={st.rows}>
          {visibleEntries.map((entry, idx) => {
            const latest = idx === 0;
            const pal = TAG_PALETTE[entry.tone];
            return (
              <LedgerRowMotion
                key={entry.id}
                animateEntrance={latest}
                reducedMotion={reducedMotion}
              >
                <View
                  testID={`lab-auto-buy-entry-${idx}`}
                  style={[st.row, latest ? st.rowLatest : st.rowOlder]}
                >
                  <EntryThumb entry={entry} latest={latest} />
                  <View style={st.rowBody}>
                    <View style={st.rowTop}>
                      <Text
                        style={[
                          latest ? st.rowTitleLatest : st.rowTitleOlder,
                          { fontSize: scaleText(latest ? 13 : 12, textScale) },
                        ]}
                        numberOfLines={1}
                      >
                        {entry.title}
                      </Text>
                      <View
                        style={[
                          st.tagPill,
                          { backgroundColor: pal.bg, borderColor: pal.border },
                        ]}
                      >
                        <Text
                          style={[
                            st.tagText,
                            { color: pal.text, fontSize: scaleText(latest ? 11 : 10.5, textScale) },
                          ]}
                          numberOfLines={1}
                        >
                          {entry.tag}
                        </Text>
                      </View>
                    </View>
                    <Text
                      style={[
                        latest ? st.rowNoteLatest : st.rowNoteOlder,
                        {
                          fontSize: scaleText(latest ? 12.5 : 11.5, textScale),
                          lineHeight: Math.round(scaleText(latest ? 12.5 : 11.5, textScale) * 1.3),
                        },
                      ]}
                    >
                      {entry.note}
                    </Text>
                  </View>
                </View>
              </LedgerRowMotion>
            );
          })}
        </View>

        {/* Optional compact expand toggle when more than 3 beats occurred */}
        {hiddenCount > 0 && (
          <TactilePressable
            testID="lab-auto-buy-ledger-toggle"
            translateY={0}
            onPress={() => setExpanded(e => !e)}
            style={st.toggleBtn}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            accessibilityLabel={expanded ? 'Show fewer shop notes' : `Show all ${entries.length} shop notes`}
          >
            <Text style={[st.toggleText, { fontSize: scaleText(11.5, textScale) }]}>
              {expanded ? 'Show fewer ▴' : `See all ${entries.length} notes ▾`}
            </Text>
          </TactilePressable>
        )}

        {/* Friendly finish stamp once Auto Buy completes */}
        {!active && doneLine && (
          <Animated.View
            testID="lab-auto-buy-ledger-done"
            style={[st.doneBar, doneAnimStyle]}
          >
            <CraftIcon name="sparkles" size={15} />
            <Text
              style={[
                st.doneText,
                {
                  fontSize: scaleText(12, textScale),
                  lineHeight: Math.round(scaleText(12, textScale) * 1.3),
                },
              ]}
            >
              {doneLine}
            </Text>
          </Animated.View>
        )}
      </View>
    </Animated.View>
  );
};

const st = StyleSheet.create({
  outer: {
    width: '100%',
    marginTop: 6,
    position: 'relative',
  },
  tape: {
    position: 'absolute',
    top: -7,
    alignSelf: 'center',
    zIndex: 4,
  },
  card: {
    width: '100%',
    backgroundColor: '#FFFDF3',
    borderRadius: 15,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#C9AE82',
    overflow: 'hidden',
    paddingHorizontal: 9,
    paddingTop: 11,
    paddingBottom: 9,
    gap: 6,
    ...PAPER_SHADOW.sm,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: 5,
    rowGap: 4,
    paddingBottom: 7,
    borderBottomWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: '#DECBA8',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
    minWidth: 0,
  },
  headerTitle: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: '#3D2919',
    flexShrink: 1,
  },
  buildPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  buildPillText: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    flexShrink: 1,
  },

  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  tallyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#FAF0D4',
    borderWidth: 1,
    borderColor: '#DFC58E',
  },
  tallyText: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: '#6A440C',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  livePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#D97706',
  },
  liveText: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: '#92400E',
  },
  dismissBtn: {
    width: 24,
    height: 24,
    borderRadius: 999,
    backgroundColor: '#F3E8D0',
    borderWidth: 1,
    borderColor: '#CBB187',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissText: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    fontSize: 15,
    lineHeight: 16,
    color: '#5C432C',
  },

  rows: {
    gap: 6,
  },
  row: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  rowLatest: {
    backgroundColor: '#FEF6DF',
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#DFB75E',
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  rowOlder: {
    backgroundColor: '#F8F1DF',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#E5D6B8',
    paddingHorizontal: 8,
    paddingVertical: 5.5,
  },
  actionThumb: {
    borderWidth: 1.25,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  rowTitleLatest: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: '#2A1810',
    flexShrink: 1,
    minWidth: 0,
  },
  rowTitleOlder: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: '#4E3824',
    flexShrink: 1,
    minWidth: 0,
  },
  tagPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  tagText: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  rowNoteLatest: {
    fontFamily: BODY_FONT,
    fontWeight: '700',
    color: '#523B26',
    flexShrink: 1,
  },
  rowNoteOlder: {
    fontFamily: BODY_FONT,
    fontWeight: '600',
    color: '#6A533D',
    flexShrink: 1,
  },

  toggleBtn: {
    alignSelf: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#F6ECD4',
    borderWidth: 1,
    borderColor: '#D6BE92',
  },
  toggleText: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '800',
    color: '#5E4226',
  },

  doneBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF3',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#9ED4B4',
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  doneText: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '800',
    color: '#14532D',
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
});

export default LabAutoBuyLedger;
