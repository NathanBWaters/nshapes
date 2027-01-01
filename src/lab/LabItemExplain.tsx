/**
 * The page behind the "?" of an item, the same one wherever an item is shown: its card, what it does in plain sentences
 * (`itemHow.ts`), a small board that plays it (`LabItemDemo.tsx`), and what the special words on the card mean. It is a
 * page to look something up on, so it may scroll; the way out does not move.
 *
 * `useItemExplain` gives a screen `explain(item)` and the page to put at the end of its tree. Every screen owns its page,
 * because on iOS a page that opens over another one has to live inside it.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { MotionModal } from '@/components/MotionModal';
import { StitchedButton } from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { INK } from '@/components/ui';
import { sfx } from '@/audio';
import { PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { MS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_WEAPON_MAP, LAB_WEAPON_UNIONS } from './catalog';
import { itemHow } from './itemHow';
import { itemScene, type ItemScene } from './itemScene';
import { LabWordList, labWordsIn } from './LabBullets';
import { LabItemCard, labItemInfo, labWeaponSlotInfo, type LabItemInfo } from './LabItemCard';
import { DemoFrame, demoSize, LabItemDemo } from './LabItemDemo';
import type { LabRunState, LabWeaponSlot } from './types';

export interface ExplainedItem {
  item: LabItemInfo;
  /** The evolved weapon that is meant. */
  branch?: 'A' | 'B';
  /** The two weapons that a Fuse is made of. */
  parts?: readonly string[];
}

/** What stands on the belt, evolved and fused as it is. */
export const explainSlot = (run: LabRunState, slot: LabWeaponSlot): ExplainedItem | undefined => {
  const info = labWeaponSlotInfo(run, slot);
  return info ? { item: info.item, branch: info.branch, parts: info.isUnion && slot.unionPartnerId ? [slot.id, slot.unionPartnerId] : undefined } : undefined;
};
export const explainRelic = (id: string): ExplainedItem | undefined => {
  const item = labItemInfo('relic', id);
  return item ? { item } : undefined;
};

/** The name an item's demo is kept under. */
export const sceneRefOf = ({ item, branch }: ExplainedItem): string => `${item.kind}:${item.id}${item.kind === 'weapon' && branch ? `:${branch}` : ''}`;

/** What a Fuse is made of, each with its own sentence. */
const halvesOf = ({ item, parts }: ExplainedItem): { name: string; how: string }[] => {
  const union = item.kind === 'union' ? LAB_WEAPON_UNIONS.find(u => u.id === item.id) : undefined;
  return (parts ?? (union ? [union.parentA, union.parentB] : [])).flatMap(id => {
    const how = itemHow('weapon', id), name = LAB_WEAPON_MAP.get(id)?.name;
    return how && name ? [{ name, how }] : [];
  });
};

const ExplainPage: React.FC<{ shown: ExplainedItem | null; onClose: () => void; clockRuns: boolean; topInset: number; bottomInset: number }> = ({ shown, onClose, clockRuns, topInset, bottomInset }) => {
  const { width, height: windowH } = useWindowDimensions();
  const textScale = useTextScale();
  /** Kept while the page leaves, so it does not go empty on its way out. */
  const [kept, setKept] = useState(shown);
  if (shown && kept !== shown) setKept(shown);
  const modal = useModalMotion(Boolean(shown));
  const ref = kept ? sceneRefOf(kept) : null;
  /** The engine plays the demo once the page stands: that work would make it stutter on its way in. */
  const [found, setFound] = useState<{ ref: string; scene: ItemScene | null } | null>(null);
  useEffect(() => {
    if (!ref || !shown) return;
    const t = setTimeout(() => setFound({ ref, scene: itemScene(ref) }), MS.panel);
    return () => clearTimeout(t);
  }, [ref, shown]);
  /** What stands above and below the demo: it takes what is left, so its words are seen without scrolling. A fuse of two
   *  weapons says too much for that on a small phone, and then the board may as well be big. */
  const [above, setAbove] = useState(0);
  const [dock, setDock] = useState(0);
  const words = useMemo(() => (kept ? labWordsIn([kept.item.bullets]) : []), [kept]);
  if (!kept || !modal.rendered) return null;

  const { item, branch } = kept;
  const room = windowH - topInset - bottomInset;
  const short = room < 640, side = width > 700 && width > room;
  const pageW = Math.min(side ? 860 : 430, width - 20);
  const inner = (side ? (pageW - 16) / 2 : pageW) - 28;
  const left = room - above - dock - 20 - 14 - 12 - Math.round(scaleText(DEMO_SAYS, textScale));
  const maxDemoH = side ? room - 190 : Math.min(330, room * 0.4, left < room * 0.27 ? room * 0.38 : left);
  const how = itemHow(item.kind, item.id, branch);
  const halves = halvesOf(kept);
  const scene = found?.ref === ref ? found.scene : undefined;
  const px = scaleText(short ? 15 : 16.5, textScale);
  const read = { fontSize: px, lineHeight: Math.round(px * 1.34) };
  const title = { fontSize: scaleText(15, textScale) };

  const demo = scene === null ? null : scene ? <LabItemDemo key={ref} scene={scene} width={inner - 12} maxH={maxDemoH} />
    : <DemoFrame height={demoSize(inner - 12, 4, maxDemoH).h} />;
  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} onRequestClose={onClose} accessibilityLabel={`${item.name}: how it works`} testID="lab-item-explain">
      <View style={[s.over, { paddingTop: topInset + 10, paddingBottom: bottomInset + 10 }]} pointerEvents={modal.closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.dark, modal.backdropStyle]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} testID="lab-item-explain-away" />
        <Animated.View style={[s.page, PAPER_SHADOW.lg, { width: pageW, maxHeight: room - 20 }, modal.panelStyle]}>
          <ScrollView style={s.scroll} contentContainerStyle={[s.content, side && s.contentSide]} showsVerticalScrollIndicator={false} bounces={false} testID="lab-item-explain-scroll">
            <View style={[s.part, side && s.half]} onLayout={e => setAbove(Math.round(e.nativeEvent.layout.height))}>
              <LabItemCard item={item} layout="row" density={short ? 'tight' : 'compact'} evolved={Boolean(branch) || item.kind === 'union'} testID="lab-item-explain-card" />
              {how ? <Text testID="lab-item-explain-how" style={[s.how, read]}>{how}</Text> : null}
              {halves.map(h => <Text key={h.name} style={[s.how, read]}><Text style={s.strong}>{h.name}: </Text>{h.how}</Text>)}
              {side && words.length > 0 && <Words words={words} title={title} />}
            </View>
            <View style={[s.part, side && s.half]}>
              {demo}
              {!side && words.length > 0 && <Words words={words} title={title} />}
            </View>
          </ScrollView>
          <View style={s.dock} onLayout={e => setDock(Math.round(e.nativeEvent.layout.height))}>
            {clockRuns && <Text style={[s.clock, { fontSize: scaleText(13.5, textScale) }]}>The clock is still running!</Text>}
            <StitchedButton testID="lab-item-explain-got-it" variant="gold" size={short ? 'md' : 'lg'} fullWidth label="Got it!" onPress={onClose} />
          </View>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

/** The two lines under the board, with the air around them (`LabItemDemo`). */
const DEMO_SAYS = 78;

const Words: React.FC<{ words: ReturnType<typeof labWordsIn>; title: { fontSize: number } }> = ({ words, title }) => (
  <View style={s.words}>
    <Text style={[s.wordsTitle, title]}>{words.length === 1 ? 'What the word means' : 'What the words mean'}</Text>
    <LabWordList words={words} testID="lab-item-explain-words" />
  </View>
);

export const useItemExplain = ({ topInset = 0, bottomInset = 0, clockRuns = false }: { topInset?: number; bottomInset?: number; /** In a party the clock is everybody's. */ clockRuns?: boolean } = {}) => {
  const [shown, setShown] = useState<ExplainedItem | null>(null);
  const explain = useCallback((next: ExplainedItem) => { sfx('click'); setShown(next); }, []);
  const close = useCallback(() => { sfx('click'); setShown(null); }, []);
  /** Put away without a word: the screen it belongs to has gone. */
  const forget = useCallback(() => setShown(null), []);
  return { explain, isOpen: shown !== null, close, forget, page: <ExplainPage shown={shown} onClose={close} clockRuns={clockRuns} topInset={topInset} bottomInset={bottomInset} /> };
};

const s = StyleSheet.create({
  over: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  // As dark as behind a wrong pick: in a fight the clock stands still here too.
  dark: { backgroundColor: 'rgba(38, 26, 16, 0.9)' },
  page: { borderRadius: 24, backgroundColor: '#FFF8EA', borderWidth: 2, borderBottomWidth: 5, borderColor: '#C9A877', overflow: 'hidden' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { padding: 14, gap: 12 },
  contentSide: { flexDirection: 'row', gap: 16 },
  part: { gap: 12 },
  half: { flex: 1, minWidth: 0 },
  how: { fontFamily: DISPLAY_FONT, fontWeight: '700', color: INK },
  strong: { fontWeight: '900' },
  words: { gap: 8, paddingTop: 2 },
  wordsTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#6B4A1F' },
  dock: { gap: 6, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12, borderTopWidth: 1.5, borderTopColor: '#E4D2AE', backgroundColor: '#FFF3DA' },
  clock: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#96250A', textAlign: 'center' },
});
