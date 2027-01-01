/**
 * Climb with friends. Before there is a team: what it is, in one picture, and one gold button that brings a friend in.
 * With a team: everybody stands in the snow with their name, and the one who leads starts the climb. Who you are, how
 * hard it is and a friend's code each have a page of their own, one tap away.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { sfx } from '@/audio';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { GoldPlayPlate, ModeDock } from '@/components/ModeChrome';
import { CraftIcon, StitchedButton } from '@/components/papercraft';
import { INK, TactilePressable } from '@/components/ui';
import { sendInvite } from '@/coop/invite';
import { MY_NAME_MAX, useMyName } from '@/coop/myName';
import { COOP_CODE_LENGTH, COOP_MAX_PLAYERS } from '@/coop/protocol';
import { useHeroPictures } from '@/heroes/useHeroPictures';
import type { CharacterName } from '@/types';
import { PAPER_SHADOW } from '@/utils/colors';
import { copyToClipboard } from '@/utils/clipboard';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS } from '@/utils/motion';
import { readRoomCode } from '@/utils/shareLink';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_FIGHTER_PASSIVES } from './catalog';
import { LabAsk, type LabQuestion } from './LabAsk';
import { labDifficulty, labEnemyFor } from './difficulty';
import { LabDifficultyScreen } from './LabDifficultyScreen';
import { HeroLands, LabHeroFaces } from './LabHeroFaces';
import { LabPlace, LabSign } from './LabPlace';
import type { SummitProgress } from './progress';
import { LAB_STARTING_HEROES } from './signatures';
import type { LabDifficultyId } from './types';
import type { LabCoopPlayerView, UseCoopLabResult } from './useCoopLab';

export interface LabTeamScreenProps {
  coop: UseCoopLabResult;
  fighter: CharacterName;
  onPick: (fighter: CharacterName) => void;
  progress: SummitProgress;
  difficulty: LabDifficultyId;
  onDifficulty: (id: LabDifficultyId) => void;
  /** A friend's code out of a link: go straight in. */
  initialCode?: string;
  server?: string;
  /** CrazyGames: this player already pressed "play with friends" outside. */
  instant?: boolean;
  /** This player is in, and can set off any time. With something to learn first, that comes before. */
  onIn: () => void;
  learns: boolean;
  onStart: () => void;
  onExit: () => void;
  topInset: number;
  bottomInset: number;
}

type Page = 'team' | 'code' | 'you' | 'hard';
const SENT_SAYS = { shared: 'Your friend will show up here.', copied: 'Link copied! Send it to your friend.', closed: '', failed: 'Tell your friend the code.' } as const;

/** What is in a field or on the clipboard: a code, or a whole link with one in it. */
export const codeIn = (raw: string): string => {
  const link = /coop=([a-z0-9]+)/i.exec(raw);
  return (link ? link[1] : raw).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, COOP_CODE_LENGTH);
};

/** "Ana", "Ana and Ben", "Ana, Ben and Cleo", "5 friends". */
export const nameFriends = (friends: readonly { name: string }[]): string =>
  friends.length > 4 ? `${friends.length} friends` : friends.length < 2 ? friends[0]?.name ?? 'your friends' : `${friends.slice(0, -1).map(f => f.name).join(', ')} and ${friends[friends.length - 1].name}`;

/** Everybody moves up a little when somebody comes. */
const MakeRoom = LinearTransition.duration(MS.move).easing(EASE.enter);

/** A phone on its side: what stands below each other elsewhere stands next to each other. */
const FLAT = 460;

const Seat: React.FC<{ width: number; size: number; name: string; faded?: boolean; pencil?: boolean; onPress?: () => void; says: string; testID: string; children: React.ReactNode }> = ({ width, size, name, faded, pencil, onPress, says, testID, children }) => {
  const textScale = useTextScale();
  const body = (
    <>
      <View style={[{ height: size }, faded && s.faded]}>{children}</View>
      <View style={[s.name, { maxWidth: width - 2 }]}>
        <Text style={[s.nameText, { fontSize: scaleText(13, textScale) }]} numberOfLines={1}>{name}</Text>
        {pencil && <CraftIcon name="pencil" size={13} />}
      </View>
    </>
  );
  return (
    <Animated.View layout={MakeRoom}>
      {onPress
        ? <TactilePressable testID={testID} onPress={onPress} translateY={BTN_PRESS.smallTranslateY} style={[s.seat, { width }]} accessibilityRole="button" accessibilityLabel={says}>{body}</TactilePressable>
        : <View testID={testID} style={[s.seat, { width }]} accessible accessibilityLabel={says}>{body}</View>}
    </Animated.View>
  );
};

const Shadow: React.FC<{ size: number }> = ({ size }) => <View style={s.shadow}><FighterAvatar character="Sloth" size={size} silhouette animate={false} lightweight /></View>;

/** Somebody in the team: a shadow until their picture has come in, and then they land. */
const Standing: React.FC<{ hero: CharacterName; size: number; wardrobe?: LabCoopPlayerView['wardrobe'] }> = ({ hero, size, wardrobe }) =>
  useHeroPictures(hero)
    ? <HeroLands size={size}><FighterAvatar character={hero} size={size} loadoutOverride={wardrobe ?? null} mood="idle" lightweight paperCutout showStandeeBase /></HeroLands>
    : <Shadow size={size} />;

export const LabTeamScreen: React.FC<LabTeamScreenProps> = ({
  coop, fighter, onPick, progress, difficulty, onDifficulty, initialCode, server, instant = false, onIn, learns, onStart, onExit, topInset, bottomInset,
}) => {
  const { width, height: windowH } = useWindowDimensions();
  const height = windowH - topInset - bottomInset;
  const textScale = useTextScale();
  const short = height < 700, narrow = width < 380, flat = height < FLAT;
  /** One friend in the picture of what this is: everybody and the foe fit next to each other. */
  const unit = Math.min(short ? 70 : 104, (width - 20) / 4.3);
  const [page, setPage] = useState<Page>('team');
  const [typed, setTyped] = useState('');
  const [sent, setSent] = useState('');
  const [question, setQuestion] = useState<LabQuestion | null>(null);

  const { roomCode, connectionState, snapshot, isHost, localPlayer: me, allyPlayers: friends, joinRoom, createRoom } = coop;
  const inTeam = Boolean(roomCode && snapshot?.phase === 'lobby');
  const busy = !inTeam && (connectionState === 'creating' || connectionState === 'connecting' || connectionState === 'reconnecting');
  const leader = friends.find(f => f.role === 'host');
  const waitsFor = friends.filter(f => !f.ready || !f.connected);

  // A link with a code goes straight to the friend who sent it, once.
  const followed = useRef<string | null>(null);
  useEffect(() => {
    const code = readRoomCode(initialCode);
    if (!code || roomCode || connectionState !== 'idle' || followed.current === code) return;
    followed.current = code;
    joinRoom(code);
  }, [initialCode, roomCode, connectionState, joinRoom]);
  const opened = useRef(false);
  useEffect(() => {
    if (!instant || initialCode || roomCode || connectionState !== 'idle' || opened.current) return;
    opened.current = true;
    void createRoom();
  }, [instant, initialCode, roomCode, connectionState, createRoom]);

  // Being here is being ready: nobody has to press anything for it. Somebody new sees their friend, then the rule.
  const notIn = inTeam && !isHost && connectionState === 'connected' && me?.ready === false;
  const tellIn = useRef(onIn);
  useEffect(() => { tellIn.current = onIn; });
  useEffect(() => { if (notIn && !learns) tellIn.current(); }, [notIn, learns, difficulty]);

  // Two of the same hero side by side, and nobody knows who is who: whoever never picked one comes as somebody else.
  const mine = me?.fighter, twin = inTeam && !isHost && !progress.lastHero && friends.some(f => f.fighter === mine);
  const moved = useRef(false);
  useEffect(() => {
    if (!twin || moved.current) return;
    moved.current = true;
    const free = [...LAB_STARTING_HEROES, ...LAB_FIGHTER_PASSIVES.map(p => p.fighter)].find(h => !friends.some(f => f.fighter === h));
    if (free) onPick(free);
  }, [twin, friends, onPick]);

  // In a team now: the code page has done its work. A new friend is heard.
  const count = inTeam ? friends.length : 0;
  const counted = useRef(count);
  useEffect(() => { if (inTeam) { setPage(at => (at === 'code' ? 'team' : at)); setTyped(''); } else setSent(''); }, [inTeam]);
  useEffect(() => {
    if (count > counted.current) { sfx('confirm'); setSent(''); }
    counted.current = count;
  }, [count]);

  const invite = () => {
    if (!roomCode) return;
    sfx('click');
    void sendInvite(roomCode, server).then(how => setSent(SENT_SAYS[how]));
  };
  const type = (raw: string) => {
    const code = codeIn(raw);
    setTyped(code);
    if (coop.errorMessage) coop.clearError();
    const whole = readRoomCode(code);
    if (whole && whole !== readRoomCode(typed)) { sfx('click'); joinRoom(whole); }
  };
  const back = () => {
    if (page !== 'team') { sfx('click'); setPage('team'); return; }
    if (!inTeam || !friends.length) { onExit(); return; }
    setQuestion({ title: 'Leave your friends?', stay: 'Stay', go: 'Leave', onGo: onExit });
  };
  const turn = (to: Page) => () => { sfx('click'); setPage(to); };
  const askRemove = (f: LabCoopPlayerView) => () => setQuestion({ title: `Take ${f.name} off the team?`, stay: `Keep ${f.name}`, go: 'Take off', onGo: () => coop.kickPlayer(f.playerId) });

  const wrong = coop.errorMessage ?? (typed.length === COOP_CODE_LENGTH && !readRoomCode(typed) ? 'A code has no 0, 1, I or O in it.' : null);
  const foe = useMemo(() => labEnemyFor(5, 'standard', { seed: 7 }), []);
  const ask = <LabAsk question={question} onClose={() => setQuestion(null)} testID="coop-ask" />;

  if (page === 'hard') return (
    <LabDifficultyScreen fighter={fighter} suggested={difficulty} firstTime={Object.keys(progress.wins).length === 0} backLabel="Back to your team"
      onPick={id => { onDifficulty(id); setPage('team'); }} onBack={back} topInset={topInset} bottomInset={bottomInset} />
  );

  if (page === 'you') return <YouPage coop={coop} fighter={fighter} onPick={onPick} progress={progress} onDone={turn('team')} short={short} topInset={topInset} bottomInset={bottomInset} />;

  if (page === 'code') return (
    <View style={s.root} testID="coop-code-page">
      <LabPlace place="camp" topInset={topInset} onBack={back} backLabel="Back" backTestID="coop-code-back">
        <View style={s.stage}><LabSign text="Your friend's code" size={short ? 19 : 23} /></View>
      </LabPlace>
      <View style={[s.body, s.bodyTop]}>
        <TextInput testID="coop-code-input" value={typed} onChangeText={type} autoFocus autoCapitalize="characters" autoCorrect={false} autoComplete="off" spellCheck={false} editable={!busy}
          placeholder="ABCD" placeholderTextColor="rgba(91, 70, 50, 0.3)" style={[s.input, busy && s.faded]} accessibilityLabel="Your friend's code" returnKeyType="go" />
        <Text style={[s.line, Boolean(wrong) && !busy && s.wrong, { fontSize: scaleText(16, textScale) }]} testID="coop-line" accessibilityLiveRegion="polite">
          {busy ? 'Finding your friend...' : wrong ?? '4 letters or numbers'}
        </Text>
      </View>
    </View>
  );

  if (!inTeam) return (
    <View style={s.root} testID="coop-entry">
      <LabPlace place="camp" topInset={topInset} onBack={back} backLabel="Back" backTestID="lab-back-menu">
        <View style={s.stage}>
          <LabSign text="Climb with friends" size={short ? 19 : 23} />
          <View style={[s.meet, { height: unit * 1.68 }]}>
            {[0, 1, 2].map(i => (
              <View key={i} style={[i < 2 ? s.shadow : null, { marginRight: unit * (i < 2 ? -0.28 : 0.18) }]}>
                <FighterAvatar character={i === 0 ? 'Axolotl' : i === 1 ? 'Sloth' : fighter} size={unit * (i === 2 ? 1.18 : 1)} silhouette={i < 2} paperCutout={i === 2} animate={i === 2} lightweight mood="idle" restingFacing="right" />
              </View>
            ))}
            <EnemyAvatar enemy={foe.enemy} size={unit * 1.46} mood="idle" animate={false} lightweight paperCutout showStandeeBase />
          </View>
        </View>
      </LabPlace>
      <View style={s.body}>
        <Text style={[s.says, { fontSize: scaleText(short ? 19 : 22, textScale) }]}>{busy ? 'One moment...' : 'You all fight the same foe, at the same time.'}</Text>
        {Boolean(wrong) && !busy && <Text style={[s.line, s.wrong, { fontSize: scaleText(16, textScale) }]} testID="coop-line" accessibilityLiveRegion="polite">{wrong}</Text>}
        {!busy && <View><StitchedButton testID="coop-have-code" variant="cream" size="lg" label="I have a code" onPress={() => { coop.clearError(); turn('code')(); }} /></View>}
      </View>
      <ModeDock bottomInset={bottomInset} narrow={narrow} centered
        above={coop.comeback && !busy ? <View style={s.above}><StitchedButton testID="coop-create-btn" variant="cream" size="sm" label="Start a new team" onPress={() => { void createRoom(); }} /></View> : undefined}>
        <View style={s.plate}>
          {coop.comeback
            ? <GoldPlayPlate testID="coop-comeback" label="Back to your friends" sub="Climb on with them" disabled={busy} narrow={narrow} onPress={() => { sfx('confirm'); joinRoom(coop.comeback!.code); }} leading={<CraftIcon name="people" size={narrow ? 28 : 38} />} />
            : <GoldPlayPlate testID="coop-create-btn" label="Invite friends" disabled={busy} narrow={narrow} onPress={() => { sfx('confirm'); void createRoom(); }} leading={<CraftIcon name="people" size={narrow ? 28 : 38} />} />}
        </View>
      </ModeDock>
    </View>
  );

  // ── A team ──
  const alone = friends.length === 0;
  const seats = 1 + friends.length + (friends.length + 1 < COOP_MAX_PLAYERS ? 1 : 0);
  const room = Math.min(width - 16, 720);
  const inRow = room / seats >= 84 ? seats : Math.min(4, Math.ceil(seats / Math.ceil(seats / 4)));
  const rows = Math.ceil(seats / inRow);
  const seatW = Math.floor(Math.min(132, room / inRow));
  const seatSize = Math.min(seatW - 6, rows > 1 ? (short ? 60 : 78) : flat ? 64 : short ? 92 : 120);
  const d = labDifficulty(difficulty);
  const offline = connectionState === 'reconnecting';
  const line = offline ? 'No connection. Trying again...' : coop.errorMessage ?? (sent || (alone ? 'Send this code to a friend.' : ''));
  return (
    <View style={s.root} testID="coop-team">
      <LabPlace place="camp" topInset={topInset} onBack={back} backLabel="Leave the team" backTestID="coop-leave">
        <View style={s.stage}>
          <LabSign text="Your team" size={short ? 17 : 21} />
          <View style={[s.seats, { width: seatW * inRow }]}>
            {me && (
              <Seat width={seatW} size={seatSize} name="You" pencil onPress={turn('you')} says="You. Change your hero or your name" testID="coop-seat-me">
                <Standing key={me.fighter} hero={me.fighter} size={seatSize} wardrobe={me.wardrobe} />
              </Seat>
            )}
            {friends.map(f => (
              <Seat key={f.playerId} width={seatW} size={seatSize} name={f.name} faded={!f.connected || (f.role === 'guest' && !f.ready)} onPress={isHost ? askRemove(f) : undefined} testID={`coop-seat-${f.playerId}`}
                says={`${f.name}, ${f.fighter}${f.connected ? '' : ', no connection'}`}>
                <Standing key={f.fighter} hero={f.fighter} size={seatSize} wardrobe={f.wardrobe} />
              </Seat>
            ))}
            {friends.length + 1 < COOP_MAX_PLAYERS && (
              <Seat width={seatW} size={seatSize} name="+ Invite" onPress={invite} says="Invite a friend" testID="coop-seat-free">
                <Shadow size={seatSize} />
              </Seat>
            )}
          </View>
        </View>
      </LabPlace>

      <View style={[s.body, short && s.bodyShort, flat && s.bodyFlat]}>
        {!isHost ? <Text style={[s.says, { fontSize: scaleText(short ? 19 : 22, textScale) }]}>You all fight the same foe, at the same time.</Text> : <TactilePressable testID="coop-room-code" translateY={BTN_PRESS.smallTranslateY} style={s.code} accessibilityRole="button" accessibilityLabel={`The code is ${roomCode!.split('').join(' ')}. Tap to copy it`}
          onPress={() => { sfx('click'); void copyToClipboard(roomCode!).then(ok => setSent(ok ? 'Code copied!' : '')); }}>
          {roomCode!.split('').map((c, i) => <View key={i} style={[s.letter, !short && s.letterBig, PAPER_SHADOW.sm]}><Text style={[s.letterText, !short && s.letterTextBig]}>{c}</Text></View>)}
        </TactilePressable>}
        <Text style={[s.line, (offline || Boolean(coop.errorMessage)) && s.wrong, { fontSize: scaleText(15.5, textScale) }]} testID="coop-line" accessibilityLiveRegion="polite">{line}</Text>
        {isHost ? (
          <TactilePressable testID="coop-difficulty" onPress={turn('hard')} translateY={BTN_PRESS.smallTranslateY} style={s.hard} accessibilityRole="button" accessibilityLabel={`How hard: ${d.name}. Tap to change`}>
            <Text style={[s.hardText, s.hardAsk, { fontSize: scaleText(15, textScale) }]}>How hard?</Text>
            <CraftIcon name={d.icon} size={24} />
            <Text style={[s.hardText, { fontSize: scaleText(16, textScale) }]}>{d.name}</Text>
            <CraftIcon name="pencil" size={16} />
          </TactilePressable>
        ) : (
          <View style={[s.hard, s.hardFixed]} testID="coop-difficulty"><CraftIcon name={d.icon} size={24} /><Text style={[s.hardText, { fontSize: scaleText(16, textScale) }]}>{d.name}</Text></View>
        )}
      </View>

      <ModeDock bottomInset={bottomInset} narrow={narrow} centered>
        <View style={s.plate}>
          {alone ? <GoldPlayPlate testID="coop-invite-btn" label="Send the invite" narrow={narrow} onPress={invite} leading={<CraftIcon name="people" size={narrow ? 28 : 38} />} />
            : isHost ? <GoldPlayPlate testID="coop-start-btn" narrow={narrow} disabled={!coop.canStartClimb || coop.startingClimb} onPress={() => { sfx('confirm'); onStart(); }} leading={<CraftIcon name="mountain-comet" size={narrow ? 28 : 38} />}
                label={coop.startingClimb ? 'Here we go!' : waitsFor.length ? `Waiting for ${waitsFor.length > 1 ? `${waitsFor.length} friends` : waitsFor[0].name}` : 'Start!'} sub={waitsFor.length || coop.startingClimb ? undefined : friends.length > 3 ? `All ${friends.length + 1} of you` : nameFriends([{ name: 'You' }, ...friends])} />
              : notIn && learns ? <GoldPlayPlate testID="coop-learn" label="How to play" sub={`${leader?.name ?? 'Your friend'} waits for you`} narrow={narrow} onPress={onIn} leading={<CraftIcon name="lightbulb" size={narrow ? 28 : 38} />} />
              : <View style={s.wait} testID="coop-in"><CraftIcon name="check-badge" size={30} /><Text style={[s.waitText, { fontSize: scaleText(narrow ? 16 : 18, textScale) }]}>{`You are in! ${leader?.name ?? 'Your friend'} starts the climb.`}</Text></View>}
        </View>
      </ModeDock>
      {ask}
    </View>
  );
};

/** Who you are: a hero (with friends, every one of them) and what your friends call you. */
const YouPage: React.FC<{ coop: UseCoopLabResult; fighter: CharacterName; onPick: (f: CharacterName) => void; progress: SummitProgress; onDone: () => void; short: boolean; topInset: number; bottomInset: number }> = ({ coop, fighter, onPick, progress, onDone, short, topInset, bottomInset }) => {
  const { width } = useWindowDimensions();
  const textScale = useTextScale();
  const mine = useMyName();
  const [name, setName] = useState(mine ?? '');
  const [wrong, setWrong] = useState<string | null>(null);
  const flat = useWindowDimensions().height - topInset - bottomInset < FLAT, size = flat ? 54 : short ? 84 : 140;
  const done = () => {
    if (name.trim() !== (mine ?? '')) {
      const no = coop.setName(name);
      if (no) { setWrong(no); return; }
    }
    onDone();
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.root} testID="coop-you">
      <LabPlace place="camp" topInset={topInset} onBack={done} backLabel="Back to your team" backTestID="coop-you-back">
        <View style={s.stage}><HeroLands key={fighter} size={size}><FighterAvatar character={fighter} size={size} mood="victory" paperCutout showStandeeBase /></HeroLands></View>
      </LabPlace>
      <View style={[s.body, short && s.bodyShort]}>
        <View style={s.nameRow}>
          <Text style={[s.nameLabel, { fontSize: scaleText(16, textScale) }]}>Your name</Text>
          <TextInput testID="coop-name-input" value={name} onChangeText={t => { setWrong(null); setName(t); }} maxLength={MY_NAME_MAX} placeholder={fighter} placeholderTextColor="rgba(91, 70, 50, 0.45)"
            autoCorrect={false} autoComplete="off" spellCheck={false} returnKeyType="done" onSubmitEditing={done} style={s.nameInput} accessibilityLabel="Your name" />
        </View>
        {wrong && <Text style={[s.line, s.wrong, { fontSize: scaleText(15, textScale) }]} testID="coop-name-wrong">{wrong}</Text>}
        <LabHeroFaces selected={fighter} progress={progress} onPick={onPick} size={flat ? 36 : short ? 42 : 50} wide={width >= 760} flat={flat} allOpen />
      </View>
      <ModeDock bottomInset={bottomInset} narrow={width < 380} centered>
        <View style={s.plate}><GoldPlayPlate testID="coop-you-done" label="That's me!" narrow={width < 380} onPress={() => { sfx('confirm'); done(); }} /></View>
      </ModeDock>
    </KeyboardAvoidingView>
  );
};

const s = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  stage: { alignItems: 'center', gap: 6, paddingBottom: 8 },
  meet: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center' },
  shadow: { opacity: 0.36 },
  faded: { opacity: 0.45 },
  seats: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', rowGap: 4 },
  seat: { alignItems: 'center' },
  name: { height: 22, marginTop: -2, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, borderRadius: 11, backgroundColor: 'rgba(255, 250, 238, 0.97)' },
  nameText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  body: { flex: 1, minHeight: 0, width: '100%', maxWidth: 560, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', padding: 14, gap: 20 },
  bodyShort: { padding: 8, gap: 12 },
  bodyFlat: { flexDirection: 'row', maxWidth: undefined, gap: 18 },
  bodyTop: { justifyContent: 'flex-start', paddingTop: 22 },
  says: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center', maxWidth: 380 },
  line: { minHeight: 20, fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744', textAlign: 'center' },
  wrong: { color: '#96250A' },
  input: { width: 236, height: 76, borderRadius: 18, borderWidth: 2, borderBottomWidth: 5, borderColor: '#CBB28B', backgroundColor: '#FFFDF7', textAlign: 'center', fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 40, letterSpacing: 10, color: INK },
  code: { flexDirection: 'row', gap: 6 },
  letter: { width: 42, height: 48, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFDF7', borderWidth: 1.75, borderBottomWidth: 4, borderColor: '#CBB28B' },
  letterBig: { width: 58, height: 66, borderRadius: 14 },
  letterText: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 27, color: INK },
  letterTextBig: { fontSize: 38 },
  hard: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 14, backgroundColor: '#FFFAEE', borderWidth: 1.75, borderBottomWidth: 3.5, borderColor: '#CBB28B' },
  hardFixed: { backgroundColor: 'transparent', borderColor: 'transparent' },
  hardAsk: { color: '#6B5744' },
  hardText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  plate: { flex: 1, maxWidth: 460 },
  above: { alignItems: 'center', paddingBottom: 8 },
  wait: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  waitText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  nameRow: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  nameLabel: { flexShrink: 0, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  nameInput: { flex: 1, minWidth: 0, maxWidth: 220, height: 46, paddingHorizontal: 12, borderRadius: 13, borderWidth: 1.75, borderBottomWidth: 3.5, borderColor: '#CBB28B', backgroundColor: '#FFFDF7', fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 18, color: INK },
});
