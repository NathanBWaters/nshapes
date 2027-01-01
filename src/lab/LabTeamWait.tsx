/** You have shopped and met the foe, your friends have not yet: everybody in the snow, and who is still missing. */
import React from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { FighterAvatar } from '@/components/fighters';
import { GoldPlayPlate, ModeDock } from '@/components/ModeChrome';
import { CraftIcon, StitchedButton } from '@/components/papercraft';
import { INK, TactilePressable } from '@/components/ui';
import { DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LabPlace, LabSign } from './LabPlace';
import { nameFriends } from './LabTeamScreen';
import type { LabCoopPlayerView } from './useCoopLab';

export const LabTeamWait: React.FC<{
  me: LabCoopPlayerView | null;
  friends: readonly LabCoopPlayerView[];
  floor: number;
  /** Only for the one who leads, and only when somebody has lost the connection. */
  onGoWithout?: () => void;
  onKeepShopping: () => void;
  onTeam: () => void;
  onExit: () => void;
  topInset: number;
  bottomInset: number;
}> = ({ me, friends, floor, onGoWithout, onKeepShopping, onTeam, onExit, topInset, bottomInset }) => {
  const { width, height: windowH } = useWindowDimensions();
  const textScale = useTextScale();
  const short = windowH - topInset - bottomInset < 700;
  const team = me ? [me, ...friends] : friends;
  const missing = friends.filter(f => !f.phaseReady || !f.connected);
  const gone = missing.filter(f => !f.connected);
  const perRow = team.length > 4 ? Math.ceil(team.length / 2) : team.length;
  const step = Math.floor(Math.min(132, Math.min(width - 16, 620) / perRow));
  const size = Math.min(step - 6, short ? 78 : 112);
  return (
    <View style={s.root} testID="coop-wait">
      <LabPlace place="camp" topInset={topInset} onBack={onExit} backLabel="Main menu" backTestID="coop-wait-back" floor={floor}>
        <TactilePressable onPress={onTeam} translateY={0} style={s.stage} accessibilityRole="button" accessibilityLabel="Your team" testID="coop-wait-team">
          <LabSign text="Your team" size={short ? 17 : 21} />
          <View style={[s.seats, { width: step * perRow }]}>
            {team.map(p => {
              const here = p === me || (p.phaseReady && p.connected);
              return (
                <View key={p.playerId} style={[s.seat, { width: step }]} accessible accessibilityLabel={`${p === me ? 'You' : p.name}: ${here ? 'ready' : p.connected ? 'still shopping' : 'no connection'}`}>
                  <View style={!here && s.faded}><FighterAvatar character={p.fighter} size={size} loadoutOverride={p.wardrobe ?? null} mood="idle" lightweight paperCutout showStandeeBase /></View>
                  <View style={[s.name, { maxWidth: step - 2 }]}>
                    <Text style={[s.nameText, { fontSize: scaleText(13, textScale) }]} numberOfLines={1}>{p === me ? 'You' : p.name}</Text>
                    {here && <CraftIcon name="check-badge" size={15} />}
                  </View>
                </View>
              );
            })}
          </View>
        </TactilePressable>
      </LabPlace>
      <View style={s.body}>
        <Text style={[s.title, { fontSize: scaleText(short ? 22 : 26, textScale) }]} testID="coop-wait-line" accessibilityLiveRegion="polite">{missing.length ? `Waiting for ${nameFriends(missing)}...` : 'Here we go!'}</Text>
        {missing.length > 0 && <Text style={[s.line, { fontSize: scaleText(16, textScale) }]}>{gone.length === missing.length ? `${nameFriends(gone)} lost the connection.` : 'The fight starts when everybody is done shopping.'}</Text>}
      </View>
      {missing.length > 0 && (
        <ModeDock bottomInset={bottomInset} narrow={width < 380} centered
          above={onGoWithout ? <View style={s.above}><StitchedButton testID="coop-keep-shopping" variant="cream" size="sm" label="Keep shopping" onPress={onKeepShopping} /></View> : undefined}>
          {onGoWithout
            ? <View style={s.plate}><GoldPlayPlate testID="coop-go-without" label={`Go on without ${nameFriends(gone)}`} narrow={width < 380} onPress={onGoWithout} leading={<CraftIcon name="swords" size={width < 380 ? 28 : 38} />} /></View>
            : <StitchedButton testID="coop-keep-shopping" variant="cream" size="lg" label="Keep shopping" onPress={onKeepShopping} />}
        </ModeDock>
      )}
    </View>
  );
};

/** One line that hangs over a screen for a moment and moves nothing: a friend's news, or a broken connection. */
export const LabTeamNews: React.FC<{ text: string | null; offline?: boolean; topInset: number }> = ({ text, offline = false, topInset }) => {
  const textScale = useTextScale();
  if (!text) return null;
  return (
    <View pointerEvents="none" style={[s.newsWrap, { top: topInset + 50 }]}>
      <View style={[s.news, offline && s.newsOffline]} testID={offline ? 'coop-offline' : 'coop-news'} accessibilityLiveRegion="polite">
        <CraftIcon name={offline ? 'chain-link' : 'people'} size={18} />
        <Text style={[s.newsText, { fontSize: scaleText(14.5, textScale) }]}>{text}</Text>
      </View>
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  stage: { alignItems: 'center', gap: 6, paddingBottom: 8 },
  seats: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', rowGap: 4 },
  seat: { alignItems: 'center' },
  faded: { opacity: 0.45 },
  name: { height: 22, marginTop: -2, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, borderRadius: 11, backgroundColor: 'rgba(255, 250, 238, 0.97)' },
  nameText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  body: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 18 },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  line: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744', textAlign: 'center' },
  above: { alignItems: 'center', paddingBottom: 8 },
  plate: { flex: 1, maxWidth: 460 },
  newsWrap: { position: 'absolute', left: 10, right: 10, alignItems: 'center', zIndex: 60 },
  news: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 6, paddingLeft: 8, paddingRight: 13, borderRadius: 17, backgroundColor: '#1D5455' },
  newsOffline: { backgroundColor: '#6B4A1E' },
  newsText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
});
