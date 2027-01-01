/**
 * Your friends in the fight, standing next to your hero. Up to three each have their hearts under them (and their name
 * where it fits); more than that stand close together, as a team does. A friend who hits hops, and the number they took
 * off the foe jumps out of them. Everything else about them is one tap away, on the team page.
 */
import React, { memo, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { FighterAvatar } from '@/components/fighters';
import Icon from '@/components/Icon';
import { CraftIcon } from '@/components/papercraft';
import { INK, TactilePressable } from '@/components/ui';
import type { CoopAllyStatus } from '@/coop/types';
import { Anchor, useAnchorsContext } from '@/fx/anchors';
import { parseCoopLoadout } from '@/rig/wardrobeStore';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, SPRING, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';

export interface FriendHit { id: string; playerId?: string; amount: number }

export interface CoopTeamRowProps {
  friends: readonly CoopAllyStatus[];
  hits?: readonly FriendHit[];
  /** How wide the place beside your hero is. */
  room: number;
  size: number;
  onOpen: () => void;
  /** Something to give is ready: the name of who gets it. */
  giftFor?: string | null;
  onGift?: () => void;
  live: boolean;
  reduced: boolean;
}

const CROWD = 4;
const NAME_NEEDS = 70;
const TAG_H = 17;

/** How much is left to see of somebody who is out or away. */
const GONE = 0.42;

/** "-24", out of the friend who did it. */
const HitNumber: React.FC<{ amount: number; reduced: boolean }> = ({ amount, reduced }) => {
  const textScale = useTextScale();
  const up = useSharedValue(reduced ? 1 : 0);
  const seen = useSharedValue(1);
  useEffect(() => {
    if (!reduced) up.value = withSpring(1, SPRING.lively);
    seen.value = withDelay(MS.hero, stayTiming(0, { duration: MS.quick, easing: EASE.exit }));
    return () => { cancelAnimation(up); cancelAnimation(seen); };
  }, [reduced, seen, up]);
  const style = useAnimatedStyle(() => ({ opacity: seen.value, transform: [{ translateY: (1 - up.value) * 14 }, { scale: 0.6 + up.value * 0.4 }] }));
  return (
    <Animated.View pointerEvents="none" style={[s.hit, style]} testID="coop-friend-hit">
      <Text style={[s.hitText, { fontSize: scaleText(14, textScale) }]}>-{amount}</Text>
    </Animated.View>
  );
};

const Friend: React.FC<{ friend: CoopAllyStatus; hit?: FriendHit; step: number; size: number; crowd: boolean; first: boolean; live: boolean; reduced: boolean }> = memo(
  function Friend({ friend, hit, step, size, crowd, first, live, reduced }) {
    const textScale = useTextScale();
    const anchors = useAnchorsContext();
    const [last, setLast] = useState(hit);
    if (hit && hit.id !== last?.id) setLast(hit);
    const hop = useSharedValue(0);
    const lastId = last?.id;
    useEffect(() => {
      if (!lastId || reduced) return;
      hop.value = withSequence(withTiming(1, { duration: MS.feedback, easing: EASE.enter }), withSpring(0, SPRING.playful));
      return () => cancelAnimation(hop);
    }, [hop, lastId, reduced]);
    const out = friend.caged, away = !friend.connected;
    const here = useSharedValue(out || away ? GONE : 1);
    useEffect(() => {
      here.value = stayTiming(out || away ? GONE : 1, { duration: MS.move, easing: EASE.state });
      return () => cancelAnimation(here);
    }, [away, here, out]);
    const hopStyle = useAnimatedStyle(() => ({ opacity: here.value, transform: [{ translateY: hop.value * -9 }] }));
    const named = step >= NAME_NEEDS;
    return (
      <View style={[s.friend, { width: step }]} testID={`coop-friend-${friend.playerId}`}>
        {last && <HitNumber key={last.id} amount={last.amount} reduced={reduced} />}
        <Animated.View style={[{ width: size, height: size }, hopStyle]}>
          <Anchor name={`ally:${friend.playerId}`} quiet>
            <View ref={first ? anchors?.ref('ally') : undefined} collapsable={false}>
              <FighterAvatar character={friend.fighter} size={size} health={out ? 0 : Math.max(1, friend.hearts)} maxHealth={friend.maxHearts} mood={out ? 'defeat' : 'idle'}
                restingFacing="right" loadoutOverride={parseCoopLoadout(friend.wardrobe ?? null)} animate={live && !away} lightweight paperCutout showStandeeBase={!crowd} />
            </View>
          </Anchor>
        </Animated.View>
        {out || away || !crowd ? (
          <View style={[s.tag, crowd && s.tagCrowd, (out || away) && s.tagGone]}>
            {out ? <Text style={[s.tagText, s.goneText, s.name, { fontSize: scaleText(crowd ? 10 : 11.5, textScale) }]} numberOfLines={1}>Out</Text>
              : away ? <Text style={[s.tagText, s.goneText, s.name, { fontSize: scaleText(crowd ? 10 : 11.5, textScale) }]} numberOfLines={1}>{named ? 'Away' : '...'}</Text>
              : <>
                {named && <Text style={[s.tagText, s.name, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>{friend.name}</Text>}
                <CraftIcon name="heart" size={12} />
                <Text style={[s.tagText, { fontSize: scaleText(11.5, textScale) }]}>{friend.hearts}</Text>
              </>}
          </View>
        ) : <View style={s.tagRoom} />}
      </View>
    );
  }
);

export const sayFriend = (f: CoopAllyStatus): string => `${f.name}, ${f.caged ? 'out' : !f.connected ? 'no connection' : `${f.hearts} ${f.hearts === 1 ? 'heart' : 'hearts'}`}`;

export const CoopTeamRow: React.FC<CoopTeamRowProps> = ({ friends, hits, room, size, onOpen, giftFor, onGift, live, reduced }) => {
  const textScale = useTextScale();
  const crowd = friends.length >= CROWD;
  const body = crowd ? Math.round(size * 0.9) : size;
  const step = Math.max(16, Math.min(crowd ? body : friends.length === 1 ? 122 : 96, Math.floor((room - (crowd ? body * 0.3 : 0)) / Math.max(1, friends.length))));
  return (
    <View style={s.row} testID="coop-team-row">
      <TactilePressable testID="coop-team-open" onPress={onOpen} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 4, bottom: 4 }} style={s.people}
        accessibilityRole="button" accessibilityLabel={`Your team. ${friends.map(sayFriend).join('. ')}`}>
        {friends.map((f, i) => {
          const mine = hits?.filter(h => h.playerId === f.playerId);
          return <Friend key={f.playerId} friend={f} hit={mine?.[mine.length - 1]} step={step} size={body} crowd={crowd} first={i === 0} live={live} reduced={reduced} />;
        })}
      </TactilePressable>
      {giftFor && onGift ? (
        <TactilePressable testID="coop-send-gift-btn" onPress={onGift} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={s.gift}
          accessibilityRole="button" accessibilityLabel={`Give ${giftFor} a gift`}>
          <Icon name="delapouite/present" size={17} noShadow />
          <Text style={[s.giftText, { fontSize: scaleText(12.5, textScale) }]}>Gift</Text>
        </TactilePressable>
      ) : null}
    </View>
  );
};

const s = StyleSheet.create({
  row: { position: 'relative', alignSelf: 'flex-end' },
  people: { flexDirection: 'row', alignItems: 'flex-end' },
  friend: { alignItems: 'center', overflow: 'visible' },
  tag: { height: TAG_H, marginTop: -3, flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 5, borderRadius: TAG_H / 2, backgroundColor: 'rgba(255, 250, 238, 0.96)', maxWidth: '100%' },
  tagCrowd: { paddingHorizontal: 3 },
  tagRoom: { height: TAG_H - 3 },
  tagGone: { backgroundColor: '#5B4632' },
  tagText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  name: { flexShrink: 1 },
  goneText: { color: '#FFFDF7' },
  hit: { position: 'absolute', top: -9, zIndex: 3, paddingHorizontal: 5, borderRadius: 8, backgroundColor: '#FFFDF7' },
  hitText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#B91C1C', fontVariant: ['tabular-nums'] },
  gift: { position: 'absolute', top: -14, right: 0, zIndex: 4, height: 30, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, borderRadius: 15, backgroundColor: PAPER.goldLight, borderWidth: 1.75, borderBottomWidth: 3.5, borderColor: '#8A5A0B' },
  giftText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
});
