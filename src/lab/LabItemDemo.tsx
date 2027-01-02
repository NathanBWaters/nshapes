/**
 * An item at work on a small board: three cards are picked, the Match hits, and then the item does its thing, one line
 * of words for each thing that happens. The board is the fight's own (`LabBoard.tsx`) and the numbers are the engine's
 * (`itemScene.ts`), so what is seen here is what happens in a fight. It plays twice and then waits to be asked again.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { type MarkLook, SPOT_MARKS } from '@/components/cardMarks';
import Icon from '@/components/Icon';
import { INK, TactilePressable } from '@/components/ui';
import { useAppActive } from '@/hooks/useAppActive';
import { sfx } from '@/audio';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, MS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_RELIC_MAP, LAB_WEAPON_MAP } from './catalog';
import { LAB_GRID_COLS } from './engine';
import { LabBoard } from './LabBoard';
import * as itemSceneMod from './itemScene';
import { sayBeat, sceneLook, type ItemScene } from './itemScene';
import scenesJson from './itemScenes.json';

const KNOWN_SCENES = scenesJson as Readonly<Record<string, unknown>>;

/** Whether this item has a recorded board demo in `itemScenes.json`. */
export const hasDemoScene = (ref: string): boolean => Object.prototype.hasOwnProperty.call(KNOWN_SCENES, ref);

const sayAfterSafe = (scene: ItemScene): string => {
  const fn = (itemSceneMod as { sayAfter?: (s: ItemScene) => string }).sayAfter;
  return typeof fn === 'function' ? fn(scene) : 'New cards come in.';
};

/** The board is laid out for the room there is, as in a fight. Only when its rows would get too low is it made smaller as a
 *  whole: so what lies on a card stays as big as it can. */
const PHONE_W = 348, ROW = 88, LOW_ROW = 62;
/** What stands over the edge of the board: the tabs of the top row, the tick of the bottom row. */
const EDGE_TOP = 9, EDGE_BOTTOM = 7;
const PLAYS = 2;
const SAYS_PX = 15;
/** How long each moment stays: long enough to look, then to read a line in a third language. */
const HOLD = { board: MS.hero * 1.7, look: MS.hero * 3.3, pick: MS.move * 1.5, hit: MS.hero * 1.7, beat: MS.hero * 3.3, after: MS.hero * 2.4, afterRich: MS.hero * 3.3 } as const;

/** 0: the board. 1 to 3: a card is picked. Then one for each beat. Last: the new board. */
const holdOf = (at: number, beats: number, named: boolean, richAfter: boolean): number =>
  at === 0 ? (named ? HOLD.look : HOLD.board) : at <= 3 ? HOLD.pick : at === 4 ? HOLD.hit : at < 4 + beats ? HOLD.beat : richAfter ? HOLD.afterRich : HOLD.after;

export const demoSize = (width: number, rows: number, maxH: number): { scale: number; w: number; h: number } => {
  const tall = (row: number): number => rows * row + 16 + EDGE_TOP + EDGE_BOTTOM;
  const scale = Math.min(1, maxH / tall(LOW_ROW));
  return { scale, w: Math.round(Math.min(width, PHONE_W * scale)), h: Math.round(Math.min(maxH, tall(ROW) * scale)) };
};

/** The empty table, until the cards are dealt onto it. */
export const DemoFrame: React.FC<{ height: number }> = ({ height }) => {
  const line = Math.round(scaleText(SAYS_PX, useTextScale()) * 1.28);
  return <View style={s.demo}><View style={{ height }} /><View style={[s.says, { minHeight: line * 2 + 12 }]} /></View>;
};

export const LabItemDemo: React.FC<{ scene: ItemScene; width: number; maxH: number }> = ({ scene, width, maxH }) => {
  const textScale = useTextScale();
  const appActive = useAppActive();
  const { before, after, pick, beats, helpers } = scene;
  const look = useMemo(() => sceneLook(scene), [scene]);
  const afterSays = useMemo(() => sayAfterSafe(scene), [scene]);
  const richAfter = afterSays !== 'New cards come in.';
  const named = look.looks.length > 0 || look.first !== 'Here is a board.';
  const last = 4 + beats.length;
  const [{ at, play }, setShow] = useState({ at: 0, play: 1 });
  const done = at === last && play >= PLAYS;
  useEffect(() => {
    if (done || !appActive) return;
    const t = setTimeout(() => setShow(st => (st.at < last ? { ...st, at: st.at + 1 } : { at: 0, play: st.play + 1 })), holdOf(at, beats.length, named, richAfter));
    return () => clearTimeout(t);
  }, [at, play, done, appActive, last, beats.length, named, richAfter]);

  const ended = at === last;
  const fight = ended ? after : before;
  const beat = at >= 4 && at < last ? beats[at - 4] : null;
  const picked = useMemo(() => (ended ? [] : pick.slice(0, Math.min(3, at)).map(c => c.id)), [pick, at, ended]);
  const size = demoSize(width, Math.ceil(Math.max(before.board.length, after.board.length) / LAB_GRID_COLS), maxH);
  const says = beat ? sayBeat(beat) : ended ? afterSays : at === 0 ? look.first : look.picks;
  const names = helpers.map(id => LAB_WEAPON_MAP.get(id)?.name ?? LAB_RELIC_MAP.get(id)?.name).filter(Boolean).join(' and ');
  const px = scaleText(SAYS_PX, textScale);
  const hotBar = Boolean((beat && at > 4) || (ended && richAfter));

  return (
    <View style={s.demo} testID="lab-item-demo">
      <View style={[s.window, { width: size.w, height: size.h }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[s.phone, { width: size.w / size.scale, height: size.h / size.scale, transform: [{ scale: size.scale }] }]}>
          <View style={s.table}>
          <LabBoard key={play} run={ended ? scene.afterRun : scene.run} fight={fight} picked={picked} step={beat && at > 4 ? beat : null} stepStays />
          </View>
        </View>
      </View>
      {/* Two lines are kept free, so the page does not jump when a long line comes. */}
      <View style={[s.says, { minHeight: Math.round(px * 1.28) * 2 + 12 }, hotBar ? s.saysHot : null]} accessibilityLiveRegion="polite">
        {done ? (
          <TactilePressable testID="lab-item-demo-again" translateY={BTN_PRESS.smallTranslateY} onPress={() => { sfx('click'); setShow({ at: 0, play: PLAYS }); }} style={s.again} accessibilityRole="button">
            <Text style={[s.saysText, { fontSize: px, lineHeight: Math.round(px * 1.28) }]}>▶ Watch again</Text>
          </TactilePressable>
        ) : (
          <>
          {at === 0 && <LookFor looks={look.looks} />}
          <Text testID="lab-item-demo-says" style={[s.saysText, { fontSize: px, lineHeight: Math.round(px * 1.28) }]} numberOfLines={3}>{says}</Text>
          </>
        )}
      </View>
      {names ? <Text style={[s.helper, { fontSize: scaleText(12.5, textScale) }]}>Shown together with {names}</Text> : null}
    </View>
  );
};

/** The mark that is spoken of, as it lies on the card or over the spot. */
const LookFor: React.FC<{ looks: readonly MarkLook[] }> = ({ looks }) => (
  <>
    {looks.map((m, idx) => (
      <View key={`${m.icon}-${idx}`} testID="lab-item-demo-mark" style={[s.mark, { backgroundColor: m.bg, borderColor: m.border }]}>
        {m === SPOT_MARKS.used ? <View style={s.dot} /> : <Icon name={m.icon} size={22} color={m.ink} noShadow />}
      </View>
    ))}
  </>
);

const s = StyleSheet.create({
  demo: { alignItems: 'center', gap: 6, paddingTop: 8, paddingHorizontal: 6, paddingBottom: 8, borderRadius: 18, backgroundColor: '#DDE9D2' },
  window: { overflow: 'hidden', borderRadius: 12 },
  phone: { position: 'absolute', left: 0, top: 0, paddingTop: EDGE_TOP, paddingBottom: EDGE_BOTTOM, transformOrigin: 'top left' },
  table: { flex: 1 },
  says: { alignSelf: 'stretch', flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: '#F4F8EE' },
  saysHot: { backgroundColor: '#FFE9A8' },
  mark: { width: 32, height: 28, borderRadius: 14, borderWidth: 1.5, borderBottomWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 13, height: 13, borderRadius: 6.5, backgroundColor: '#DC2626' },
  saysText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  again: { paddingHorizontal: 16, paddingVertical: 5, borderRadius: 12, backgroundColor: '#FFFBF1', borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: '#A98654' },
  helper: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: INK, opacity: 0.7, textAlign: 'center' },
});
