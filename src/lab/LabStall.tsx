/**
 * The market stall the Shop is: a wall of planks from the awning down to the counter, a shelf under every card, a wooden
 * sign on two ropes, and the hero who shops for you and says why (`LabStallNote`).
 */
import React, { memo, useEffect, useRef } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { CraftIcon, NB3_HUB_ASSETS, NB3_HUB_SLICES, NineSlicePlate } from '@/components/papercraft';
import { TactilePressable } from '@/components/ui';
import { PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, SHOP_AUTO, SPRING, reducedFadeMs, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { EntryThumb, type AutoBuyLedgerEntry } from './LabAutoBuyLedger';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

/** The planks behind the cards. */
export const StallWall: React.FC = memo(function StallWall() {
  return (
    <View pointerEvents="none" style={s.wall}>
      <Image source={NB3_HUB_ASSETS.stallPlanks} resizeMode="stretch" accessibilityIgnoresInvertColors style={s.planks} />
      <View style={s.lamplight} />
      <View style={s.underAwning} />
    </View>
  );
});

/** The board a card stands on. */
export const StallShelf: React.FC<{ thin?: boolean; joined?: boolean }> = ({ thin = false, joined = false }) => (
  <View pointerEvents="none" style={[s.shelf, thin && s.shelfThin, joined && s.shelfJoined]}><View style={s.shelfTop} /></View>
);

/** The name of the stall, on two ropes. */
export const StallSign: React.FC<{ text: string; size: number }> = memo(function StallSign({ text, size }) {
  const px = scaleText(size, useTextScale());
  return (
    <View style={s.signHung}>
      <View style={s.ropes}><View style={s.rope} /><View style={s.rope} /></View>
      <View style={s.sign}>
        <NineSlicePlate source={NB3_HUB_ASSETS.stallSign} slice={NB3_HUB_SLICES.stallSign.slice} edgeWidth={NB3_HUB_SLICES.stallSign.edgeWidth} />
        <Text style={[s.signText, { fontSize: px, lineHeight: Math.round(px * 1.2) }]}>{text}</Text>
      </View>
    </View>
  );
});

/** What the hero says while Auto Buy shops for you: what they just did and why, and at the end how it went. */
export const LabStallNote: React.FC<{
  entry: AutoBuyLedgerEntry; count: number; active: boolean; doneLine: string | null; totalSpent: number; small?: boolean; reducedMotion: boolean;
  onOpen: () => void; onDismiss: () => void;
}> = ({ entry, count, active, doneLine, totalSpent, small = false, reducedMotion, onOpen, onDismiss }) => {
  const textScale = useTextScale();
  const op = useSharedValue(IS_TEST ? 1 : 0);
  const scale = useSharedValue(IS_TEST || reducedMotion ? 1 : SHOP_AUTO.noteOpenScale);
  useEffect(() => {
    if (IS_TEST) return;
    op.value = stayTiming(1, { duration: reducedMotion ? reducedFadeMs(SHOP_AUTO.ledgerOpenMs) : SHOP_AUTO.ledgerOpenMs, easing: EASE.enter });
    if (!reducedMotion) scale.value = withTiming(1, { duration: SHOP_AUTO.ledgerOpenMs, easing: EASE.enter });
    return () => { cancelAnimation(op); cancelAnimation(scale); };
  }, [op, scale, reducedMotion]);
  const style = useAnimatedStyle(() => ({ opacity: op.value, transform: [{ scale: scale.value }] }));

  const done = !active && Boolean(doneLine);
  const saying = done ? 'done' : entry.id;
  const said = useRef(saying);
  useEffect(() => {
    if (said.current === saying) return;
    said.current = saying;
    if (IS_TEST || reducedMotion) return;
    scale.value = SHOP_AUTO.noteSayScale;
    scale.value = withSpring(1, SPRING.snappy);
  }, [saying, scale, reducedMotion]);
  const line = scaleText(small ? 12 : 12.5, textScale);
  const note = { fontSize: line, lineHeight: Math.round(line * 1.28) };
  return (
    <Animated.View style={[s.note, small && s.noteSmall, style]} testID="lab-stall-note">
      <View style={s.noteTail} />
      <TactilePressable testID="lab-stall-note-open" translateY={0} disabled={active} onPress={onOpen} style={[s.noteInside, small && s.noteInsideSmall, !active && s.noteInsideDone]}
        accessibilityRole="button" accessibilityLabel={done ? `${doneLine} See all ${count} shop notes` : `${entry.title}. ${entry.note}`}>
        {done ? (
          <View style={s.noteRow} testID="lab-stall-note-done">
            <CraftIcon name="sparkles" size={24} />
            <View style={s.noteWords}>
              <Text style={[s.noteTitle, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={2}>{doneLine}</Text>
              <View style={s.noteFacts}>
                <CraftIcon name="coin" size={13} /><Text style={[s.noteCost, { fontSize: scaleText(12, textScale) }]}>{totalSpent}</Text>
                <Text style={[s.noteAll, { fontSize: scaleText(12, textScale) }]}>See all {count}</Text>
              </View>
            </View>
          </View>
        ) : (
          <View style={s.noteRow}>
            <EntryThumb entry={entry} latest={!small} />
            <View style={s.noteWords}>
              <View style={s.noteHead}>
                <Text style={[s.noteTitle, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={1}>{entry.title}</Text>
                <Text style={[s.noteCost, { fontSize: scaleText(12, textScale) }]}>{entry.tag}</Text>
              </View>
              <Text style={[s.noteText, note]} numberOfLines={2}>{entry.note}</Text>
            </View>
          </View>
        )}
      </TactilePressable>
      {!active && (
        <TactilePressable testID="lab-stall-note-close" translateY={BTN_PRESS.smallTranslateY} onPress={onDismiss} hitSlop={{ top: 10, bottom: 10, left: 8, right: 10 }}
          style={s.noteClose} accessibilityRole="button" accessibilityLabel="Hide shop notes">
          <Text style={s.noteCloseText}>×</Text>
        </TactilePressable>
      )}
    </Animated.View>
  );
};

const s = StyleSheet.create({
  wall: { ...StyleSheet.absoluteFillObject, overflow: 'hidden', backgroundColor: '#5B3A22' },
  /** The top of the picture is a strip of cardboard: it stays above the edge. */
  planks: { position: 'absolute', left: 0, right: 0, top: '-10%', width: '100%', height: '111%' },
  lamplight: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(222, 160, 92, 0.30)' },
  underAwning: { position: 'absolute', top: 0, left: 0, right: 0, height: 10, backgroundColor: 'rgba(38, 20, 8, 0.28)' },

  shelf: { height: 11, marginTop: -2, marginHorizontal: -5, borderRadius: 3, backgroundColor: '#94602F', borderBottomWidth: 3, borderBottomColor: '#5E3A1B', overflow: 'hidden', ...PAPER_SHADOW.md },
  shelfThin: { height: 7, borderBottomWidth: 2 },
  shelfJoined: { marginHorizontal: -8 },
  shelfTop: { height: 3, backgroundColor: '#D5A066' },

  signHung: { alignItems: 'center' },
  ropes: { flexDirection: 'row', justifyContent: 'space-between', width: '58%', height: 15, marginBottom: -3 },
  rope: { width: 2.5, height: '100%', borderRadius: 1, backgroundColor: '#8A6239' },
  sign: { paddingHorizontal: 22, paddingTop: 7, paddingBottom: 9 },
  signText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFF6E2', textAlign: 'center', letterSpacing: 0.5, textShadowColor: 'rgba(58, 32, 12, 0.85)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 1, zIndex: 2 },

  note: { flex: 1, minWidth: 0, backgroundColor: '#FFFDF7', borderRadius: 16, borderWidth: 1.75, borderBottomWidth: 4, borderColor: '#CBB28B', marginBottom: 6, transformOrigin: 'left bottom' },
  noteSmall: { marginBottom: 2 },
  noteTail: { position: 'absolute', left: -8, bottom: 16, width: 14, height: 14, backgroundColor: '#FFFDF7', borderLeftWidth: 1.75, borderBottomWidth: 1.75, borderColor: '#CBB28B', transform: [{ rotate: '45deg' }] },
  noteInside: { minHeight: 62, justifyContent: 'center', paddingVertical: 7, paddingHorizontal: 10 },
  noteInsideSmall: { minHeight: 46, paddingVertical: 3, paddingHorizontal: 8 },
  /** The cross stands on its corner. */
  noteInsideDone: { paddingRight: 22 },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noteWords: { flex: 1, minWidth: 0, gap: 1 },
  noteHead: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  noteTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#3D2919' },
  noteCost: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#8A5A0B', fontVariant: ['tabular-nums'] },
  noteText: { fontFamily: BODY_FONT, fontWeight: '600', color: '#4A3826' },
  noteFacts: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  noteAll: { marginLeft: 6, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#1D5FA8' },
  noteClose: { position: 'absolute', top: -9, right: -7, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3E8D0', borderWidth: 1.5, borderColor: '#B99A68' },
  noteCloseText: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 17, lineHeight: 19, color: '#5C432C' },
});
