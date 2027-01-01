/**
 * An item at work on a small board: three cards are picked, the Set hits, and then the item does its thing, one line of
 * words for each thing that happens. The board, the effects and the numbers are the game's own (`itemScene.ts`), so what
 * is seen here is what happens in a fight. It plays twice and then waits to be asked again.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import GameBoard from '@/components/GameBoard';
import { INK, TactilePressable } from '@/components/ui';
import { useAppActive } from '@/hooks/useAppActive';
import { sfx } from '@/audio';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, MS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_WEAPON_MAP } from './catalog';
import { LabBoardOverlay } from './LabChainOverlay';
import { sayBeat, type ItemScene } from './itemScene';

const COLUMNS = 3;
/** The board is laid out as on a phone and then made smaller as a whole, so its cards look as they do in a fight. */
const PHONE_W = 348, PHONE_ROW = 88;
const PLAYS = 2;
const SAYS_PX = 15;
/** How long each moment stays: long enough to look, then to read a line in a third language. */
const HOLD = { board: MS.hero * 1.7, pick: MS.move * 1.5, set: MS.hero * 1.7, beat: MS.hero * 3.3, after: MS.hero * 2.4 } as const;

/** 0: the board. 1 to 3: a card is picked. Then one for each beat. Last: the new board. */
const holdOf = (at: number, beats: number): number =>
  at === 0 ? HOLD.board : at <= 3 ? HOLD.pick : at === 4 ? HOLD.set : at < 4 + beats ? HOLD.beat : HOLD.after;

export const demoSize = (width: number, rows: number, maxH: number): { scale: number; w: number; h: number } => {
  const boardH = rows * PHONE_ROW + 16;
  const scale = Math.min(1, width / PHONE_W, maxH / boardH);
  return { scale, w: Math.round(PHONE_W * scale), h: Math.round(boardH * scale) };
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
  const last = 4 + beats.length;
  const [{ at, play }, setShow] = useState({ at: 0, play: 1 });
  const done = at === last && play >= PLAYS;
  useEffect(() => {
    if (done || !appActive) return;
    const t = setTimeout(() => setShow(s => (s.at < last ? { ...s, at: s.at + 1 } : { at: 0, play: s.play + 1 })), holdOf(at, beats.length));
    return () => clearTimeout(t);
  }, [at, play, done, appActive, last, beats.length]);

  const ended = at === last;
  const fight = ended ? after : before;
  const beat = at >= 4 && at < last ? beats[at - 4] : null;
  const picked = useMemo(() => (ended ? [] : pick.slice(0, Math.min(3, at)).map(c => c.id)), [pick, at, ended]);
  const size = demoSize(width, Math.ceil(Math.max(before.board.length, after.board.length) / COLUMNS), maxH);
  const says = beat ? sayBeat(beat) : ended ? 'New cards come in.' : at === 0 ? 'Here is a board.' : 'You pick 3 cards: a Set!';
  const names = helpers.map(id => LAB_WEAPON_MAP.get(id)?.name).filter(Boolean).join(' and ');
  const px = scaleText(SAYS_PX, textScale);

  return (
    <View style={s.demo} testID="lab-item-demo">
      <View style={[s.window, { width: size.w, height: size.h }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[s.phone, { width: PHONE_W, height: size.h / size.scale, transform: [{ scale: size.scale }] }]}>
          <GameBoard key={play} cards={fight.board} columns={COLUMNS} activeAttributes={fight.activeAttributes} picked={picked} connections={fight.connections}
            slotPower={fight.slotPower} slotStamps={fight.boardSlotStamps} oiledSlots={fight.oiledSlots} />
          <LabBoardOverlay boardLength={fight.board.length} slotPower={fight.slotPower} columns={COLUMNS} activeStep={beat && at > 4 ? beat : null} hideSlotPowerBadges marksStay />
        </View>
      </View>
      {/* Two lines are kept free, so the page does not jump when a long line comes. */}
      <View style={[s.says, { minHeight: Math.round(px * 1.28) * 2 + 12 }, beat && at > 4 ? s.saysHot : null]} accessibilityLiveRegion="polite">
        {done ? (
          <TactilePressable testID="lab-item-demo-again" translateY={BTN_PRESS.smallTranslateY} onPress={() => { sfx('click'); setShow({ at: 0, play: PLAYS }); }} style={s.again} accessibilityRole="button">
            <Text style={[s.saysText, { fontSize: px, lineHeight: Math.round(px * 1.28) }]}>▶ Watch again</Text>
          </TactilePressable>
        ) : (
          <Text testID="lab-item-demo-says" style={[s.saysText, { fontSize: px, lineHeight: Math.round(px * 1.28) }]} numberOfLines={3}>{says}</Text>
        )}
      </View>
      {names ? <Text style={[s.helper, { fontSize: scaleText(12.5, textScale) }]}>Shown together with {names}</Text> : null}
    </View>
  );
};

const s = StyleSheet.create({
  demo: { alignItems: 'center', gap: 6, paddingTop: 8, paddingHorizontal: 6, paddingBottom: 8, borderRadius: 18, backgroundColor: '#DDE9D2' },
  window: { overflow: 'hidden', borderRadius: 12 },
  phone: { position: 'absolute', left: 0, top: 0, transformOrigin: 'top left' },
  says: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: '#F4F8EE' },
  saysHot: { backgroundColor: '#FFE9A8' },
  saysText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  again: { paddingHorizontal: 16, paddingVertical: 5, borderRadius: 12, backgroundColor: '#FFFBF1', borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: '#A98654' },
  helper: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: INK, opacity: 0.7, textAlign: 'center' },
});
