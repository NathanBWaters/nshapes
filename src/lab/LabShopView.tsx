/**
 * Summit Peak Shop (`src/lab/LabShopView.tsx`): four cards to choose from, and one way out.
 *
 * Top bar: back, hearts, and the one coin purse. It flashes what the floor paid for five seconds
 * (or until you spend), then shows only your total. Then the four offers, a row of small jobs
 * (Lock, Roll, Heal, Evolve), the odds bar and your weapons. The next foe and the gold
 * plate that starts the fight are pinned under the thumb.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { EnemyAvatar } from '@/components/enemies';
import { CraftIcon } from '@/components/papercraft';
import { FighterAvatar } from '@/components/fighters';
import { RollingNumber } from '@/components/RollingNumber';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import { DockButton, GoldPlayPlate, ModeDock } from '@/components/ModeChrome';
import { AnimatedDisclosure, INK, TactilePressable } from '@/components/ui';
import { RotatingCaret } from '@/components/hudShared';
import { band, sfx } from '@/audio';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { SpotlightTarget } from '@/spotlight';
import { PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING, exitMs } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_RARITIES } from './catalog';
import { labEnemyFor } from './difficulty';
import { computeLabLiveStats, getUnderstudyTargets, LAB_EVOLVE_SHOP_COST, LAB_HEAL_COST, LAB_MAX_WEAPONS, relicCount, understudyStatus } from './engine';
import { LabWordList, labWordsIn } from './LabBullets';
import { LabGrowthStrip } from './LabGrowthStrip';
import { LabItemArt, LabItemCard, labItemInfo, LabPriceTag, LabToolButton, LabTraitChips } from './LabItemCard';
import { LabPlace, LabSign, LabTag } from './LabPlace';
import type { LabRunState } from './types';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
const WAVE_PAYOUT_SHOW_MS = 5000;
/** The last floor whose pay has been counted into the purse on screen. */
let countedPay = '';

const formatCoinTotal = (n: number): string => `${Math.round(n)}`;

export interface LabShopViewProps {
  run: LabRunState;
  funRating: FunRating | null;
  funTags: FunTag[];
  onRateFight: (rating: FunRating | null, tags: FunTag[]) => void;
  onBuyOffer: (index: number) => void;
  onToggleLock: (index: number) => void;
  onReroll: () => void;
  onHeal: () => void;
  onReorderWeapon?: (fromIdx: number, toIdx: number) => void;
  onOpenEvoModal?: () => void;
  onOpenBuild: () => void;
  onOpenBreakdown: () => void;
  onNextFloor: () => void;
  onExit: () => void;
  /** Optional Co-Op multiplayer Shop integrations (omitted in Solo runs). */
  isCoop?: boolean;
  /** A player's first Shop: four cards, Roll, a heart and the way out. The rest waits for the next one. */
  first?: boolean;
  coopBanner?: React.ReactNode;
  coopComparisonCard?: React.ReactNode;
  coopNextFloorLabel?: string;
  coopNextFloorActive?: boolean;
  /** Safe-area space under the pinned dock. */
  topInset?: number;
  bottomInset?: number;
}

export const LabShopView: React.FC<LabShopViewProps> = ({
  run,
  funRating,
  funTags,
  onRateFight,
  onBuyOffer,
  onToggleLock,
  onReroll,
  onHeal,
  onReorderWeapon,
  onOpenEvoModal,
  onOpenBuild,
  onOpenBreakdown,
  onNextFloor,
  onExit,
  isCoop,
  first = false,
  coopBanner,
  coopComparisonCard,
  coopNextFloorLabel,
  coopNextFloorActive,
  topInset = 0,
  bottomInset = 0,
}) => {
  const { width: winW, height: winH } = useWindowDimensions();
  const textScale = useTextScale();
  const reducedMotion = useReducedMotion();
  const [lockMode, setLockMode] = useState(false);
  const [showWords, setShowWords] = useState(false);
  /** Where the last purchase was, for the first Shop's guide to say what it does for you. */
  const [boughtAt, setBoughtAt] = useState(-1);
  const scrollRef = useRef<ScrollView | null>(null);

  const shop = run.shop;
  const [pointed] = useState(() => (shop?.offers ?? []).findIndex(o => !o.sold && o.price <= run.coins && (o.kind === 'relic' || run.weapons.length < LAB_MAX_WEAPONS)));
  const stats = useMemo(() => computeLabLiveStats(run, null), [run]);
  const nextEnemy = useMemo(() => labEnemyFor(run.floor, run.difficulty), [run.floor, run.difficulty]);
  const unevolvedWeapons = useMemo(
    () => run.weapons.filter(id => !run.evolvedWeapons.includes(id)),
    [run.weapons, run.evolvedWeapons]
  );

  const lastVic = run.lastVictory;
  const coinReward = lastVic?.coinReward ?? 0;
  const victoryKey = lastVic ? `${run.runId}-f${lastVic.floor}` : '';
  // The pay for a floor counts up once, and only while nothing has been spent. The Shop is taken down whenever the Evolve
  // screen opens, so what has been counted is remembered outside it. The purse never keeps a number of its own: apart
  // from the moment before the count-up, what it shows is what you have.
  const [paying] = useState(() => Boolean(lastVic && coinReward > 0 && countedPay !== victoryKey && run.coins === lastVic.coinsAfterReward));
  const [counted, setCounted] = useState(() => IS_TEST || reducedMotion || !paying);
  const [payShown, setPayShown] = useState(paying);
  const untouched = run.coins === lastVic?.coinsAfterReward;
  const purse = counted || !untouched ? run.coins : lastVic?.coinsBeforeReward ?? run.coins;
  const purseScale = useSharedValue(1);
  const payOp = useSharedValue(1);

  useEffect(() => {
    if (!paying) return;
    countedPay = victoryKey;
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (!IS_TEST && !reducedMotion) {
      timers.push(setTimeout(() => {
        setCounted(true);
        try { band.cue('coins', { amount: Math.min(8, Math.max(3, Math.round(coinReward / 12))) }); } catch { sfx('coin'); }
        purseScale.value = withSequence(withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.enter }), withSpring(1, SPRING.snappy));
      }, 120));
    }
    timers.push(setTimeout(() => { payOp.value = withTiming(0, { duration: exitMs(MS.quick), easing: EASE.exitSoft }); }, WAVE_PAYOUT_SHOW_MS));
    timers.push(setTimeout(() => setPayShown(false), WAVE_PAYOUT_SHOW_MS + exitMs(MS.quick) + 20));
    return () => { timers.forEach(clearTimeout); cancelAnimation(purseScale); cancelAnimation(payOp); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paying]);

  // "+38" next to a purse that has just been spent from would be a lie, so it goes with the first coin that moves.
  const showPay = payShown && untouched;
  const dismissPay = () => setPayShown(false);

  const purseAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: purseScale.value }],
  }));
  const payStyle = useAnimatedStyle(() => ({ opacity: payOp.value }));

  if (!shop) return null;
  // The effect words on the cards for sale, so a new player can look them up without leaving the Shop.
  const words = labWordsIn(shop.offers.filter(o => !o.sold).flatMap(o => labItemInfo(o.kind === 'relic' ? 'relic' : 'weapon', o.itemId)?.bullets ?? []));

  const isFreeReroll = shop.freeRerollsLeft > 0;
  const effectiveRerollCost = isFreeReroll ? 0 : shop.rerollCost;
  const healAmount = 2 + relicCount(run, 'medic-pouch');
  const heartsFull = shop.healed || run.hearts >= run.maxHearts;
  const canOpenEvo = Boolean(onOpenEvoModal) && unevolvedWeapons.length > 0 && (!first || run.freeEvoTokens > 0);
  const hasFreeEvo = run.freeEvoTokens > 0 && canOpenEvo;
  const narrow = winW < 380;
  const wide = winW >= 760;
  const short = winH < 700;
  const beltFullNow = run.weapons.length >= LAB_MAX_WEAPONS;
  const understudy = understudyStatus(run);
  const copied = new Set(getUnderstudyTargets(run));
  // The order of the belt only matters to the Understudy, so the arrows only appear with it.
  /** On a small phone four cards do not fit beside what the hero says, so it points at one. */
  const pointAt = first && winH < 780 ? pointed : -1;
  const canPoint = first && pointed >= 0;
  const canReorder = Boolean(onReorderWeapon) && run.weapons.length >= 2 && run.weapons.includes('understudy');

  return (
    <View style={st.root} testID="lab-shop-view">
      <LabPlace place="stall" topInset={topInset} onBack={onExit} backLabel="Leave the climb" backTestID="lab-shop-exit" floor={run.floor}
        right={
          <>
            {stats.shields > 0 && <LabTag icon="shield" value={stats.shields} label={`${stats.shields} shields`} />}
            <LabTag icon="heart" value={run.hearts} label={`${run.hearts} of ${run.maxHearts} hearts`} hot={run.hearts <= 1} />
            <SpotlightTarget id="lab:shop-coins"><Animated.View style={purseAnimStyle} testID="lab-shop-coins">
              <LabTag icon="coin" label={`${run.coins} coins`}>
                <RollingNumber
                  value={purse} format={formatCoinTotal} durationMs={520} popOnChange
                  style={StyleSheet.flatten([st.purseText, { fontSize: scaleText(15, textScale) }])}
                  testID="lab-shop-coins-total"
                />
              </LabTag>
              {showPay && (
                <Animated.View style={[st.earned, payStyle]} testID="lab-shop-coin-earned">
                  <Text style={[st.earnedText, { fontSize: scaleText(14, textScale) }]}>+{coinReward}</Text>
                </Animated.View>
              )}
            </Animated.View></SpotlightTarget>
          </>
        }>
        <View style={st.stall}>
          <FighterAvatar character={run.fighter} size={short ? 66 : 84} mood="idle" lightweight paperCutout showStandeeBase />
          <View style={st.stallMiddle}>
            <Text style={[st.nextWord, { fontSize: scaleText(13, textScale) }]}>Next foe</Text>
            <LabSign text={nextEnemy.name} size={short ? 15 : 16.5} />
            <LabTraitChips traits={nextEnemy.startTraits} changes={Boolean(nextEnemy.shiftTraits)} />
          </View>
          <EnemyAvatar enemy={nextEnemy.enemy} size={short ? 70 : 90} mood="idle" animate={false} lightweight paperCutout showStandeeBase />
        </View>
      </LabPlace>

      <ScrollView ref={scrollRef} style={st.scroll} contentContainerStyle={[st.content, wide && st.contentWide]} showsVerticalScrollIndicator={false}>
        {coopBanner}
        {coopComparisonCard}

        {!!lastVic?.grew?.length && <LabGrowthStrip grew={lastVic.grew} floor={lastVic.floor} play={paying && !IS_TEST && !reducedMotion} />}

        {lockMode && (
          <View style={st.lockNote} testID="lab-lock-mode-banner">
            <CraftIcon name="lock" size={18} />
            <Text style={[st.lockNoteText, { fontSize: scaleText(13.5, textScale) }]}>Tap a card to keep it for the next Shop</Text>
          </View>
        )}

        <SpotlightTarget id={canPoint && pointAt < 0 ? 'lab:shop-offers' : null} scrollRef={scrollRef} style={st.offers}>
          {shop.offers.map((offer, idx) => {
            const item = labItemInfo(offer.kind === 'relic' ? 'relic' : 'weapon', offer.itemId);
            if (!item) return null;
            const canAfford = run.coins >= offer.price;
            const beltFull = item.kind === 'weapon' && beltFullNow;
            const canBuy = !offer.sold && canAfford && !beltFull;
            const picking = lockMode && !offer.sold;
            const place = wide ? st.offerQuarter : winW >= 340 ? st.offerHalf : st.offerFull;
            const card = (
              <LabItemCard
                key={offer.id}
                testID={`lab-shop-offer-${idx}`}
                item={{ ...item, rarity: offer.rarity }}
                style={first ? st.offerFill : place}
                used={offer.sold}
                dimmed={!offer.sold && !picking && !canBuy}
                disabled={!picking && !canBuy}
                borderColor={offer.locked && !offer.sold ? '#8A4B0F' : undefined}
                tab={offer.sold ? null
                  : offer.locked ? { text: 'Kept', craftIcon: 'lock', color: '#8A4B0F', testID: `lab-shop-held-${idx}` }
                  : offer.signature ? { text: `Made for ${run.fighter}`, craftIcon: 'star', color: '#A16207', testID: `lab-shop-signature-${idx}` }
                  : offer.fitsHero ? { text: 'Fits your hero', craftIcon: 'star', color: '#6D28D9' }
                  : offer.synergyCallout ? { text: 'Fits your build', craftIcon: 'chain-link', color: '#0F6B62' } : null}
                corner={
                  <LabPriceTag
                    testID={`lab-shop-price-${idx}`}
                    coins={offer.price}
                    word={offer.sold ? 'Yours' : picking ? (offer.locked ? 'Kept ✓' : 'Keep') : beltFull ? 'Belt full' : offer.gift ? 'Free' : undefined}
                    tone={offer.sold || (beltFull && !picking) ? 'quiet' : picking ? (offer.locked ? 'saved' : 'quiet') : offer.gift ? 'free' : canAfford ? 'gold' : 'cant'}
                  />
                }
                onPress={() => {
                  if (offer.sold) return;
                  if (lockMode) onToggleLock(idx);
                  else if (canBuy) { dismissPay(); setBoughtAt(idx); onBuyOffer(idx); }
                }}
                accessibilityLabel={offer.sold ? `${item.name}, yours` : lockMode ? `${offer.locked ? 'Stop keeping' : 'Keep'} ${item.name} for the next Shop` : offer.gift ? `Take ${item.name} for free` : `Buy ${item.name} for ${offer.price} coins`}
              />
            );
            if (!first) return card;
            // The guide keeps finding both places after a purchase and a Roll, so its steps are counted right.
            return (
              <SpotlightTarget key={offer.id} id={idx === pointAt ? 'lab:shop-offers' : null} scrollRef={scrollRef} style={place}>
                <SpotlightTarget id={idx === boughtAt ? 'lab:shop-bought' : null} scrollRef={scrollRef} style={st.offerFill}>{card}</SpotlightTarget>
              </SpotlightTarget>
            );
          })}
        </SpotlightTarget>

        <View style={st.tools}>
          {!first && <SpotlightTarget id="lab:shop-lock" scrollRef={scrollRef} style={st.toolSlot}>
            <LabToolButton
              testID="lab-shop-lock-mode" craftIcon="lock" label={lockMode ? 'Done' : 'Lock'} note={lockMode ? undefined : 'Free'}
              tone={lockMode ? 'on' : 'plain'} selected={lockMode} onPress={() => setLockMode(m => !m)}
              accessibilityLabel={lockMode ? 'Done keeping cards' : 'Lock: keep cards for the next Shop'}
            />
          </SpotlightTarget>}
          <SpotlightTarget id="lab:shop-roll" scrollRef={scrollRef} style={st.toolSlot}>
          <LabToolButton
            testID="lab-shop-reroll" craftIcon="dice" label="Roll" tone={isFreeReroll ? 'free' : 'plain'}
            coins={isFreeReroll ? undefined : shop.rerollCost} note={isFreeReroll ? 'Free' : undefined}
            disabled={run.coins < effectiveRerollCost}
            onPress={() => { setLockMode(false); if (effectiveRerollCost > 0) dismissPay(); onReroll(); }}
            accessibilityLabel={isFreeReroll ? 'Roll four new cards for free' : `Roll four new cards for ${shop.rerollCost} coins`}
          />
          </SpotlightTarget>
          <LabToolButton
            testID="lab-shop-heal" craftIcon="heart" label={`+${healAmount} ♥`} coins={heartsFull ? undefined : LAB_HEAL_COST} note={heartsFull ? 'Full' : undefined}
            disabled={heartsFull || run.coins < LAB_HEAL_COST}
            onPress={() => { dismissPay(); onHeal(); }}
            accessibilityLabel={`Heal ${healAmount} hearts for ${LAB_HEAL_COST} coins`}
          />
          {canOpenEvo && (
            <LabToolButton
              testID="lab-shop-open-evo" craftIcon="sparkles" label="Evolve" tone={hasFreeEvo ? 'free' : 'plain'}
              coins={hasFreeEvo ? undefined : LAB_EVOLVE_SHOP_COST} note={hasFreeEvo ? 'Free' : undefined}
              onPress={() => onOpenEvoModal?.()} accessibilityLabel={hasFreeEvo ? 'Evolve a weapon for free' : `Evolve a weapon for ${LAB_EVOLVE_SHOP_COST} coins`}
            />
          )}
        </View>

        {!first && words.length > 0 && (
          <View style={st.words}>
            <TactilePressable testID="lab-shop-words" onPress={() => setShowWords(w => !w)} translateY={0} style={st.wordsBtn}
              accessibilityRole="button" accessibilityState={{ expanded: showWords }}>
              <CraftIcon name="lightbulb" size={20} />
              <Text style={[st.wordsText, { fontSize: scaleText(13.5, textScale) }]}>What do these words mean?</Text>
              <RotatingCaret open={showWords} size={12} color={INK} />
            </TactilePressable>
            <AnimatedDisclosure visible={showWords}><View style={st.wordsList}><LabWordList words={words} testID="lab-shop-word-list" /></View></AnimatedDisclosure>
          </View>
        )}

        <View style={st.belt} testID="lab-shop-weapon-belt">
          <View style={st.beltHead}>
            <Text style={[st.beltTitle, { fontSize: scaleText(14.5, textScale) }]}>Your weapons</Text>
            <Text style={[st.beltCount, { fontSize: scaleText(13, textScale) }]}>{run.weapons.length}/{LAB_MAX_WEAPONS}</Text>
          </View>
          {understudy && (
            <View testID="lab-shop-understudy-status" style={[st.understudy, understudy.warn && st.understudyWarn]}>
              <Text style={[st.understudyText, understudy.warn && st.understudyTextWarn, { fontSize: scaleText(12.5, textScale) }]}>{understudy.text}</Text>
            </View>
          )}
          <View style={st.slots}>
            {Array.from({ length: LAB_MAX_WEAPONS }).map((_, i) => {
              const wid = run.weapons[i];
              const evolved = Boolean(wid && run.evolvedWeapons.includes(wid));
              const item = wid ? labItemInfo('weapon', wid, evolved) : null;
              if (!item) return <View key={i} style={st.slot}><View style={st.slotEmpty} /></View>;
              return (
                <View key={wid} style={st.slot}>
                  <TactilePressable
                    testID={`lab-shop-belt-slot-${i}`} onPress={onOpenBuild}
                    style={[st.slotBtn, copied.has(wid) && st.slotCopied]}
                    accessibilityRole="button" accessibilityLabel={`${item.name}${evolved ? ' (evolved)' : ''}${copied.has(wid) ? ', copied by the Understudy' : ''}`}
                  >
                    <LabItemArt item={item} size={narrow ? 40 : 46} evolved={evolved} />
                  </TactilePressable>
                  {canReorder && (
                    <View style={st.moveRow}>
                      {([-1, 1] as const).map(step => {
                        const off = i + step < 0 || i + step >= run.weapons.length;
                        const dir = step < 0 ? 'left' : 'right';
                        return (
                          <TactilePressable key={dir} testID={`lab-shop-weapon-move-${dir}-${i}`} disabled={off} onPress={() => onReorderWeapon?.(i, i + step)}
                            hitSlop={{ top: 4, bottom: 8, left: 0, right: 0 }} style={[st.moveBtn, off && st.moveOff]} accessibilityRole="button" accessibilityLabel={`Move ${item.name} ${dir}`}>
                            <Text style={st.moveText}>{step < 0 ? '◀' : '▶'}</Text>
                          </TactilePressable>
                        );
                      })}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        </View>

        {/* The odds: how likely each card colour is, as a bar in those colours. */}
        {!first && <View
          style={st.odds} testID="lab-shop-rarity-odds" accessible
          accessibilityLabel={`Luck ${stats.luck}. ${LAB_RARITIES.map((r, i) => `${r.label} ${shop.rarityOdds[i] ?? 0}%`).join(', ')}`}
        >
          <Text style={[st.oddsLabel, { fontSize: scaleText(12.5, textScale) }]}>Luck <Text style={st.oddsLuck}>+{stats.luck}</Text></Text>
          <View style={st.oddsBar}>
            {LAB_RARITIES.map((r, i) => {
              const pct = shop.rarityOdds[i] ?? 0;
              return pct > 0 ? (
                <View key={r.tier} style={[st.oddsPart, { flexGrow: Math.max(pct, 9), backgroundColor: r.color }]}>
                  <Text style={[st.oddsPct, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>{pct}%</Text>
                </View>
              ) : null;
            })}
          </View>
        </View>}

        {lastVic && (
          <RoundFunPrompt compact title="Was that floor fun?" rating={funRating} tags={funTags} onChange={onRateFight} testIDPrefix="lab-fun" />
        )}
      </ScrollView>

      <ModeDock
        bottomInset={bottomInset} narrow={narrow} centered
      >
        <DockButton testID="lab-shop-build-btn" craftIcon="briefcase" label="My Build" onPress={onOpenBuild} accessibilityLabel="My Build: everything you own" />
        <SpotlightTarget id="lab:shop-fight" style={st.plateSlot}>
          <GoldPlayPlate
            testID="lab-shop-next-floor" narrow={narrow}
            label={coopNextFloorLabel ?? `Fight Floor ${run.floor}`} labelLines={coopNextFloorLabel ? 2 : 1}
            sub={coopNextFloorLabel ? undefined : `${nextEnemy.hp.toLocaleString('en-US')} health`}
            selected={isCoop ? Boolean(coopNextFloorActive) : undefined}
            leading={<CraftIcon name="swords" size={narrow ? 34 : 40} />}
            onPress={() => { setLockMode(false); onNextFloor(); }}
          />
        </SpotlightTarget>
        {run.lastFloorHistory.length > 0 && <DockButton testID="lab-shop-breakdown-btn" craftIcon="target" label="Damage" onPress={onOpenBreakdown} accessibilityLabel="Damage: what each item did last floor" />}
      </ModeDock>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  scroll: { flex: 1 },
  content: { padding: 12, paddingTop: 18, paddingBottom: 20, gap: 13, maxWidth: 540, width: '100%', alignSelf: 'center' },
  contentWide: { maxWidth: 940 },

  purseText: { fontFamily: MONO_FONT, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  earned: { position: 'absolute', top: 35, right: 2, backgroundColor: '#15703A', borderRadius: 999, borderWidth: 2, borderColor: PAPER.stickerWhite, paddingHorizontal: 9, paddingVertical: 1 },
  stall: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, paddingTop: 16, paddingBottom: 5 },
  nextWord: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', textShadowColor: '#3B2C1E', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3, marginBottom: -4 },
  stallMiddle: { flex: 1, minWidth: 0, alignItems: 'center', alignSelf: 'center', gap: 6 },
  earnedText: { fontFamily: MONO_FONT, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },

  lockNote: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: '#FBE7B8', borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#8A4B0F', paddingVertical: 8, paddingHorizontal: 10, marginBottom: 4 },
  lockNoteText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#5F320A', flexShrink: 1 },

  offers: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 16 },
  offerFill: { flexGrow: 1 },
  offerFull: { width: '100%' },
  offerHalf: { flexBasis: '46%', flexGrow: 1 },
  offerQuarter: { flexBasis: '22%', flexGrow: 1 },

  tools: { flexDirection: 'row', gap: 8, marginTop: 2 },
  toolSlot: { flex: 1, minWidth: 0 },

  odds: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  oddsLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  oddsLuck: { color: '#15703A' },
  oddsBar: { flex: 1, flexDirection: 'row', height: 21, borderRadius: 7, overflow: 'hidden', borderWidth: 1.5, borderColor: '#8C7354' },
  oddsPart: { flexBasis: 0, minWidth: 30, alignItems: 'center', justifyContent: 'center' },
  oddsPct: { fontFamily: MONO_FONT, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },

  words: { alignSelf: 'stretch' },
  wordsBtn: { alignSelf: 'center', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10 },
  wordsText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  wordsList: { padding: 12, borderRadius: 15, backgroundColor: '#FFFAEE', borderWidth: 1.5, borderColor: '#CDB993' },
  belt: { gap: 8, backgroundColor: PAPER.creamDeep, borderRadius: 15, borderWidth: 1.5, borderColor: '#CDB993', padding: 11 },
  beltHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  beltTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  beltCount: { fontFamily: MONO_FONT, fontWeight: '900', color: '#5C4A3A', fontVariant: ['tabular-nums'] },
  slots: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  slot: { flex: 1, minWidth: 0, alignItems: 'center', gap: 4 },
  slotBtn: { minHeight: 48, minWidth: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 2, borderColor: 'transparent' },
  slotCopied: { borderColor: '#7C3AED' },
  slotEmpty: { width: 44, height: 44, marginTop: 2, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B59B78' },
  moveRow: { flexDirection: 'row', gap: 2 },
  moveBtn: { width: 25, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 7, borderWidth: 1.2, borderBottomWidth: 2.5, borderColor: '#BCA380', backgroundColor: PAPER.stickerWhite },
  moveOff: { opacity: 0.3 },
  moveText: { fontSize: 11, fontWeight: '900', color: INK },
  understudy: { backgroundColor: '#EDE9FE', borderRadius: 9, paddingHorizontal: 9, paddingVertical: 5 },
  understudyWarn: { backgroundColor: '#FBE7B8' },
  understudyText: { fontFamily: BODY_FONT, fontWeight: '800', color: '#5B21B6' },
  understudyTextWarn: { color: '#7A3E06' },

  plateSlot: { flex: 1, minWidth: 0, maxWidth: 300 },
});

export default LabShopView;
