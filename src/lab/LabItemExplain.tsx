/**
 * The page behind the "?" of an item or hero, the same one wherever it is shown: its card, what it does in plain
 * sentences (`itemHow.ts` or hero guide), Lv 1–5 upgrade track for weapons, a small real-engine board that plays it
 * (`LabItemDemo.tsx`), and what EVERY special word on the card or in the explanation means. It is a page to look
 * something up on, so it may scroll; the way out does not move.
 *
 * `useItemExplain` gives a screen `explain(item)` and the page to put at the end of its tree. Every screen owns its
 * page, because on iOS a page that opens over another one has to live inside it.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import { StitchedButton } from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { INK, TactilePressable } from '@/components/ui';
import { sfx } from '@/audio';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import type { CharacterName } from '@/types';
import { PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, MS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getLabFighterPassive, LAB_WEAPON_MAP } from './catalog';
import { itemHow } from './itemHow';
import { itemScene, type ItemScene } from './itemScene';
import { LabBullets, LabWordList, labWordsInTexts, sanitizeSetWord, type LabExplainWordId } from './LabBullets';
import { cardTabs, LabCardTab } from './LabCardTab';
import { LabItemCard, labHeroItemInfo, labItemInfo, labWeaponSlotInfo, type LabItemInfo } from './LabItemCard';
import { DemoFrame, demoSize, hasDemoScene, LabItemDemo } from './LabItemDemo';
import { buildWeaponLevelTrack, clampWeaponLevel } from './weaponUpgrades';
import type { LabRunState, LabWeaponLevel, LabWeaponSlot } from './types';

export { hasDemoScene };

export interface ExplainedItem {
  item: LabItemInfo;
  /** The evolved weapon branch that is meant. */
  branch?: 'A' | 'B';
  /** Weapon level (`1..5`) to highlight in the upgrade strip. */
  level?: LabWeaponLevel;
  /** When opened from a Shop/Chest upgrade preview (`Lv X → Lv Y`). */
  upgradeFromLevel?: number;
}

/** What stands on the belt, leveled and evolved as it is. */
export const explainSlot = (run: LabRunState, slot: LabWeaponSlot): ExplainedItem | undefined => {
  const info = labWeaponSlotInfo(run, slot);
  return info ? { item: info.item, branch: info.branch, level: info.level } : undefined;
};

export const explainRelic = (id: string): ExplainedItem | undefined => {
  const item = labItemInfo('relic', id);
  return item ? { item } : undefined;
};

export const explainHero = (fighter: CharacterName): ExplainedItem => ({
  item: labHeroItemInfo(fighter),
});

/** The name an item's demo is kept under (`hero:<fighterName>` for Heroes, `<kind>:<id>[:A|:B]` otherwise). */
export const sceneRefOf = ({ item, branch }: ExplainedItem): string => {
  if (item.kind === 'hero') return `hero:${item.id}`;
  return `${item.kind}:${item.id}${item.kind === 'weapon' && branch ? `:${branch}` : ''}`;
};

const itemHowAny = itemHow as (kind: string, id: string, branch?: 'A' | 'B') => string | null;

const howOf = ({ item, branch }: ExplainedItem): string | null => {
  if (item.kind === 'hero') {
    const raw = itemHowAny('hero', item.id) ?? getLabFighterPassive(item.id as CharacterName).summary;
    return raw ? sanitizeSetWord(raw) : null;
  }
  const raw = itemHow(item.kind, item.id, branch);
  return raw ? sanitizeSetWord(raw) : null;
};

/** Context subtitle above an evolved weapon card name. */
const formerNameOf = ({ item, branch }: ExplainedItem): string | undefined => {
  if (item.kind === 'weapon' && branch) {
    return LAB_WEAPON_MAP.get(item.id)?.name;
  }
  return undefined;
};

interface ExplainPageProps {
  shown: ExplainedItem | null;
  backLabel?: string | null;
  onBack?: () => void;
  onInspectRelated?: (next: ExplainedItem) => void;
  onClose: () => void;
  clockRuns: boolean;
  topInset: number;
  bottomInset: number;
}

const ExplainPage: React.FC<ExplainPageProps> = ({
  shown,
  backLabel,
  onBack,
  onInspectRelated,
  onClose,
  clockRuns,
  topInset,
  bottomInset,
}) => {
  const { width, height: windowH } = useWindowDimensions();
  const textScale = useTextScale();
  const scrollRef = useRef<ScrollView | null>(null);

  /** Kept while the page leaves, so it does not go empty on its way out. */
  const [kept, setKept] = useState(shown);
  if (shown && kept !== shown) setKept(shown);

  const modal = useModalMotion(Boolean(shown));
  const ref = kept ? sceneRefOf(kept) : null;
  const hasDemo = Boolean(ref && hasDemoScene(ref));

  /** The engine plays the demo once the page stands: that work would make it stutter on its way in. */
  const [found, setFound] = useState<{ ref: string; scene: ItemScene | null } | null>(null);
  useEffect(() => {
    if (!ref || !shown) return;
    if (!hasDemo) return;
    let cancelled = false;
    const t = setTimeout(() => {
      if (!cancelled) setFound({ ref, scene: itemScene(ref) });
    }, MS.panel);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [ref, shown, hasDemo]);

  // Reset scroll to the top whenever the user opens a different item.
  useEffect(() => {
    if (shown && ref) {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [shown, ref]);

  useAndroidBackHandler(() => {
    if (onBack && backLabel) {
      onBack();
    } else {
      onClose();
    }
    return true;
  }, Boolean(shown));

  /** What stands above and below the demo: it takes what is left, so its words are seen without scrolling. */
  const [above, setAbove] = useState(0);
  const [dock, setDock] = useState(0);

  const how = useMemo(() => (kept ? howOf(kept) : null), [kept]);
  const levelTrack = useMemo(
    () => (kept && kept.item.kind === 'weapon' ? buildWeaponLevelTrack(kept.item.id, Boolean(kept.branch), kept.branch ?? 'A') : []),
    [kept]
  );
  const starterWeapons = useMemo(() => {
    if (!kept || kept.item.kind !== 'hero') return [];
    const passive = getLabFighterPassive(kept.item.id as CharacterName);
    return passive.starterWeapons
      .map(id => labItemInfo('weapon', id))
      .filter((w): w is LabItemInfo => Boolean(w));
  }, [kept]);

  const words = useMemo<LabExplainWordId[]>(() => {
    if (!kept) return [];
    const trackTexts = levelTrack.map(r => sanitizeSetWord(r.summary));
    return labWordsInTexts([kept.item.bullets], [how, ...trackTexts], { kind: kept.item.kind });
  }, [kept, how, levelTrack]);

  if (!kept || !modal.rendered) return null;

  const { item, branch, level, upgradeFromLevel } = kept;
  const isHero = item.kind === 'hero';
  const heroPassive = isHero ? getLabFighterPassive(item.id as CharacterName) : null;
  const activeLv = item.kind === 'weapon' ? clampWeaponLevel(level ?? 1) : undefined;
  const prevBullets =
    item.kind === 'weapon' && upgradeFromLevel !== undefined && activeLv !== undefined && activeLv > upgradeFromLevel
      ? labItemInfo('weapon', item.id, Boolean(branch), branch ?? 'A', upgradeFromLevel)?.bullets
      : undefined;

  const room = Math.max(280, windowH - topInset - bottomInset);
  const short = room < 640;
  const wideScreen = width >= 600 && width > room;
  const hasRightCol = hasDemo || (wideScreen && (starterWeapons.length > 0 || words.length > 0));
  const side = wideScreen && hasRightCol;
  const pageW = Math.min(side ? (hasDemo ? 860 : 760) : 450, width - 20);
  const inner = (side ? (pageW - 16) / 2 : pageW) - 28;
  const left = room - above - dock - 20 - 14 - 12 - Math.round(scaleText(DEMO_SAYS, textScale));
  const maxDemoH = side
    ? Math.max(150, room - 180)
    : Math.max(145, Math.min(330, room * 0.4, left < room * 0.27 ? room * 0.38 : left));
  const scene = !hasDemo ? null : found?.ref === ref ? found.scene : undefined;
  const px = scaleText(short ? 15 : 16.5, textScale);
  const read = { fontSize: px, lineHeight: Math.round(px * 1.36) };
  const eyebrowStyle = { fontSize: scaleText(12, textScale) };
  const title = { fontSize: scaleText(15, textScale) };
  const formerName = formerNameOf(kept);

  const demo = !hasDemo
    ? null
    : scene === null
      ? null
      : scene
        ? <LabItemDemo key={ref} scene={scene} width={inner - 12} maxH={maxDemoH} />
        : <DemoFrame height={demoSize(inner - 12, 4, maxDemoH).h} />;

  const heroCard = isHero && heroPassive ? (
    <View style={s.heroCard} testID="lab-item-explain-card">
      <View style={s.heroTop}>
        <FighterAvatar character={item.id as CharacterName} size={short ? 64 : 80} mood="victory" lightweight paperCutout showStandeeBase />
        <View style={s.heroHead}>
          <Text style={[s.heroName, { fontSize: scaleText(short ? 18 : 21, textScale) }]}>{item.name}</Text>
          <Text style={[s.heroTitle, { fontSize: scaleText(13.5, textScale) }]}>{heroPassive.title}</Text>
        </View>
      </View>
      <LabBullets bullets={item.bullets} size={short ? 13.5 : 14.5} />
    </View>
  ) : null;

  const starterSection = starterWeapons.length > 0 ? (
    <View style={s.sectionBox} testID="lab-item-explain-starters">
      <Text style={[s.eyebrow, eyebrowStyle]}>Starts with (they work automatically)</Text>
      <View style={s.starterList}>
        {starterWeapons.map(w => (
          <View key={w.id} style={cardTabs.row}>
            <View style={cardTabs.card}>
              <LabItemCard item={w} layout="row" density="tight" testID={`lab-explain-starter-${w.id}`} />
            </View>
            {onInspectRelated && (
              <View style={[cardTabs.column, cardTabs.slim]}>
                <LabCardTab
                  testID={`lab-explain-starter-why-${w.id}`}
                  icon="why"
                  word="Info"
                  tone="why"
                  small
                  onPress={() => onInspectRelated({ item: w })}
                  accessibilityLabel={`How ${w.name} works`}
                />
              </View>
            )}
          </View>
        ))}
      </View>
    </View>
  ) : null;

  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} onRequestClose={onBack && backLabel ? onBack : onClose} accessibilityLabel={`${item.name}: how it works`} testID="lab-item-explain">
      <View style={[s.over, { paddingTop: topInset + 10, paddingBottom: bottomInset + 10 }]} pointerEvents={modal.closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.dark, modal.backdropStyle]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={() => { if (!modal.closing) onClose(); }} accessible={false} testID="lab-item-explain-away" />
        <Animated.View style={[s.page, PAPER_SHADOW.lg, { width: pageW, maxHeight: room - 20 }, modal.panelStyle]}>
          <ScrollView
            ref={scrollRef}
            style={s.scroll}
            contentContainerStyle={[s.content, side && s.contentSide]}
            showsVerticalScrollIndicator
            bounces={false}
            testID="lab-item-explain-scroll"
          >
            <View style={[s.part, side && s.half]} onLayout={e => setAbove(Math.round(e.nativeEvent.layout.height))}>
              {heroCard ?? (
                <LabItemCard
                  item={item}
                  layout="row"
                  density={short ? 'tight' : 'compact'}
                  evolved={Boolean(branch)}
                  formerName={formerName}
                  level={activeLv}
                  upgradeFromLevel={upgradeFromLevel}
                  upgradeFromBullets={prevBullets}
                  testID="lab-item-explain-card"
                />
              )}
              {how ? (
                <View style={s.howBox}>
                  <Text style={[s.eyebrow, eyebrowStyle]}>{isHero ? 'How this hero plays' : 'How it works'}</Text>
                  <Text testID="lab-item-explain-how" style={[s.how, read]}>{how}</Text>
                </View>
              ) : null}
              {levelTrack.length > 0 && (
                <View style={s.track} testID="lab-item-explain-levels">
                  <Text style={[s.wordsTitle, title]}>Upgrades (Lv 1–5)</Text>
                  <View style={s.trackRows}>
                    {levelTrack.map(row => {
                      const isTarget = activeLv === row.level;
                      const isPrev = upgradeFromLevel === row.level;
                      const isCapstone = row.level === 5;
                      return (
                        <View
                          key={row.level}
                          style={[
                            s.trackRow,
                            isTarget && (upgradeFromLevel !== undefined ? s.trackRowNext : s.trackRowNow),
                            isPrev && s.trackRowPrev,
                            isCapstone && !isTarget && s.trackRowCap,
                          ]}
                        >
                          <View style={[s.trackLvPill, isTarget && s.trackLvPillOn, isCapstone && s.trackLvPillCap]}>
                            <Text style={[s.trackLvText, (isTarget || isCapstone) && s.trackLvTextOn, { fontSize: scaleText(11.5, textScale) }]}>
                              {isCapstone ? '★5' : `Lv ${row.level}`}
                            </Text>
                          </View>
                          <Text style={[s.trackDesc, { fontSize: scaleText(short ? 12 : 13, textScale) }]}>
                            {sanitizeSetWord(row.summary)}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}
              {side && hasDemo && words.length > 0 && <Words words={words} title={title} />}
            </View>
            {side ? (
              <View style={[s.part, s.half]}>
                {demo ? (
                  <View style={s.demoSection}>
                    <Text style={[s.eyebrow, eyebrowStyle]}>See it on the board</Text>
                    {demo}
                  </View>
                ) : null}
                {starterSection}
                {!hasDemo && words.length > 0 && <Words words={words} title={title} />}
              </View>
            ) : (
              <View style={s.part}>
                {demo ? (
                  <View style={s.demoSection}>
                    <Text style={[s.eyebrow, eyebrowStyle]}>See it on the board</Text>
                    {demo}
                  </View>
                ) : null}
                {starterSection}
                {words.length > 0 && <Words words={words} title={title} />}
              </View>
            )}
          </ScrollView>
          <View style={s.dock} onLayout={e => setDock(Math.round(e.nativeEvent.layout.height))}>
            {clockRuns && <Text style={[s.clock, { fontSize: scaleText(13.5, textScale) }]}>The clock is still running!</Text>}
            <View style={s.dockRow}>
              {backLabel && onBack ? (
                <TactilePressable
                  testID="lab-item-explain-back"
                  onPress={() => { if (!modal.closing) onBack(); }}
                  translateY={BTN_PRESS.smallTranslateY}
                  style={s.backBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`Back to ${backLabel}`}
                >
                  <Text style={[s.backBtnText, { fontSize: scaleText(14, textScale) }]} numberOfLines={1}>
                    ← {backLabel}
                  </Text>
                </TactilePressable>
              ) : null}
              <View style={s.gotItWrap}>
                <StitchedButton testID="lab-item-explain-got-it" variant="gold" size={short ? 'md' : 'lg'} fullWidth label="Got it!" onPress={() => { if (!modal.closing) onClose(); }} />
              </View>
            </View>
          </View>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

/** The two lines under the board, with the air around them (`LabItemDemo`). */
const DEMO_SAYS = 78;

const Words: React.FC<{ words: readonly LabExplainWordId[]; title: { fontSize: number } }> = ({ words, title }) => (
  <View style={s.words}>
    <Text style={[s.wordsTitle, title]}>{words.length === 1 ? 'What the word means' : 'What the words mean'}</Text>
    <LabWordList words={words} testID="lab-item-explain-words" />
  </View>
);

export const useItemExplain = ({
  topInset = 0,
  bottomInset = 0,
  clockRuns = false,
}: {
  topInset?: number;
  bottomInset?: number;
  /** In a party the clock is everybody's. */
  clockRuns?: boolean;
} = {}) => {
  const [stack, setStack] = useState<ExplainedItem[]>([]);
  const shown = stack.length > 0 ? stack[stack.length - 1] : null;
  const previous = stack.length > 1 ? stack[stack.length - 2] : null;

  const explain = useCallback((next: ExplainedItem) => {
    sfx('click');
    setStack([next]);
  }, []);
  const inspectRelated = useCallback((next: ExplainedItem) => {
    sfx('click');
    setStack(prev => [...prev, next]);
  }, []);
  const goBack = useCallback(() => {
    sfx('click');
    setStack(prev => (prev.length > 1 ? prev.slice(0, -1) : []));
  }, []);
  const close = useCallback(() => {
    sfx('click');
    setStack([]);
  }, []);
  /** Put away without a word: the screen it belongs to has gone. */
  const forget = useCallback(() => setStack([]), []);

  return {
    explain,
    isOpen: shown !== null,
    close,
    forget,
    page: (
      <ExplainPage
        shown={shown}
        backLabel={previous?.item.name ?? null}
        onBack={previous ? goBack : undefined}
        onInspectRelated={inspectRelated}
        onClose={close}
        clockRuns={clockRuns}
        topInset={topInset}
        bottomInset={bottomInset}
      />
    ),
  };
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
  eyebrow: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#7A5423', textTransform: 'uppercase', letterSpacing: 0.6 },
  howBox: { gap: 4, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 14, backgroundColor: '#FFF2D6', borderWidth: 1.5, borderColor: '#E5CFA0' },
  how: { fontFamily: DISPLAY_FONT, fontWeight: '700', color: INK },
  heroCard: { gap: 10, padding: 12, borderRadius: 15, backgroundColor: '#FFFBF1', borderWidth: 2, borderColor: '#D6B67D' },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroHead: { flex: 1, minWidth: 0, gap: 2 },
  heroName: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  heroTitle: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#7A5423' },
  sectionBox: { gap: 8 },
  starterList: { gap: 8 },
  demoSection: { gap: 6 },
  words: { gap: 8, paddingTop: 2 },
  wordsTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#6B4A1F' },
  track: { gap: 6, paddingTop: 2 },
  trackRows: { gap: 4 },
  trackRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10, backgroundColor: '#F7EBD2', borderWidth: 1.25, borderColor: '#E1CEA8' },
  trackRowNow: { backgroundColor: '#FEF3C7', borderColor: '#D97706' },
  trackRowNext: { backgroundColor: '#E7F8E9', borderColor: '#15803D' },
  trackRowPrev: { backgroundColor: '#F3E8D0', borderColor: '#C5A267' },
  trackRowCap: { backgroundColor: '#FFF5DB', borderColor: '#D99B26' },
  trackLvPill: { minWidth: 38, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, alignItems: 'center', backgroundColor: '#E6D4B2' },
  trackLvPillOn: { backgroundColor: '#15803D' },
  trackLvPillCap: { backgroundColor: '#B45309' },
  trackLvText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#5B3E16', fontVariant: ['tabular-nums'] },
  trackLvTextOn: { color: '#FFFDF7' },
  trackDesc: { flex: 1, minWidth: 0, fontFamily: DISPLAY_FONT, fontWeight: '700', color: '#33261A' },
  dock: { gap: 6, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12, borderTopWidth: 1.5, borderTopColor: '#E4D2AE', backgroundColor: '#FFF3DA' },
  dockRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  backBtn: { minHeight: 46, maxWidth: '46%', justifyContent: 'center', paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#FFFBF1', borderWidth: 1.75, borderBottomWidth: 3.5, borderColor: '#B9986B' },
  backBtnText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  gotItWrap: { flex: 1, minWidth: 0 },
  clock: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#96250A', textAlign: 'center' },
});
