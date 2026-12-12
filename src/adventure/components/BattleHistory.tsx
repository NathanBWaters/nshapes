/**
 * Camp → History: DPM timeline chart and every battle fought, newest first.
 * Tap a battle (or a bar on the chart) to expand its damage split, gear,
 * and open the full FightReplay breakdown.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Pressable, useWindowDimensions } from 'react-native';
import Svg, { Line, Path, Text as SvgText } from 'react-native-svg';
import Icon from '@/components/Icon';
import {
  CraftIcon,
  PaperRibbon,
  PaperSurface,
  StitchedButton,
  WashiTape,
  type PaperRibbonTone,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { FighterAvatar } from '@/components/fighters';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { copyToClipboard } from '@/utils/clipboard';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { sfx } from '@/audio';
import type { AdventureSave } from '../types';
import { FIGHTERS } from '../data/fighters';
import {
  buildReplayWeapons,
  formatDuration,
  formatWhen,
  summarize,
  type BattleOutcome,
  type BattleRecord,
  type FightReplayData,
} from '../history';
import { buildDamageStoryFromReplay } from '../engine/damageStory';
import BattleDamageStory from './BattleDamageStory';
import FightReplay, { DamageSplitBar, REPLAY_SERIES, barPath, niceMax, splitLogDamage } from './FightReplay';
import WeaponExplainer from './WeaponExplainer';
import { beltSynergyAttrSet } from '../ui/synergyMeta';
import { INK, PopIn } from './ui';
import { STAGGER, staggerDelay } from '@/utils/motion';

/** Battles shown at first, and added by each "show older" */
const PAGE = 30;
/** Most recent battles shown in the DPM timeline chart */
const CHART_CAP = 24;

const OUTCOME: Record<Exclude<BattleOutcome, 'won' | 'survived'>, { label: string; tone: PaperRibbonTone }> = {
  lost: { label: 'DEFEATED', tone: 'crimson' },
  practice: { label: 'PRACTICE', tone: 'gold' },
  left: { label: 'LEFT EARLY', tone: 'cream' },
};

const BAR_COLOR: Record<BattleOutcome, string> = {
  won: REPLAY_SERIES.clock.color,
  survived: REPLAY_SERIES.clock.color,
  lost: PAPER.crimson,
  practice: REPLAY_SERIES.triggered.color,
  left: '#9B8E80',
};

const MUTED = PAPER.inkMuted;
const GRID = '#E2D6C2';
const CHART_AXIS_W = 34;
const CHART_TOP = 12;
const CHART_H = 104;
const CHART_BOTTOM = 20;

const fighterDefFor = (name: string) => FIGHTERS.find(f => f.name === name);
const keyOf = (b: BattleRecord, chronologicalIndex: number) => `${b.at}-${chronologicalIndex}`;

interface Props {
  history: readonly BattleRecord[];
  /** Optional Adventure save so legacy gear & replay cards only show unlocked evolutions */
  save?: AdventureSave;
  /** "Now", for the dates (injectable so they can be tested) */
  now?: number;
  onRateBattle?: (battle: BattleRecord, rating: FunRating | null, tags: FunTag[]) => void;
}

const BattleHistory: React.FC<Props> = ({ history, save, now, onRateBattle }) => {
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [replay, setReplay] = useState<{ data: FightReplayData; fightId?: string } | null>(null);
  const [copiedIdKey, setCopiedIdKey] = useState<string | null>(null);
  const copyIdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => () => {
    mountedRef.current = false;
    if (copyIdTimerRef.current) {
      clearTimeout(copyIdTimerRef.current);
      copyIdTimerRef.current = null;
    }
  }, []);

  const handleCopyBattleId = async (rowKey: string, id: string) => {
    sfx('click');
    if (await copyToClipboard(id)) {
      if (!mountedRef.current) return;
      setCopiedIdKey(rowKey);
      if (copyIdTimerRef.current) clearTimeout(copyIdTimerRef.current);
      copyIdTimerRef.current = setTimeout(() => {
        copyIdTimerRef.current = null;
        if (mountedRef.current) setCopiedIdKey(null);
      }, 1500);
    }
  };
  const clock = useMemo(() => now ?? Date.now(), [now]);
  const totals = useMemo(() => summarize(history), [history]);
  // Newest first for the list
  const battles = useMemo(() => [...history].reverse(), [history]);

  // Up to the newest CHART_CAP fights, oldest → newest (left → right)
  const chartItems = useMemo(() => {
    const start = Math.max(0, history.length - CHART_CAP);
    return history.slice(start).map((b, i) => ({
      battle: b,
      key: keyOf(b, start + i + 1),
      descIndex: history.length - 1 - (start + i),
    }));
  }, [history]);

  if (battles.length === 0) {
    return (
      <View style={st.emptyHost}>
        <WashiTape variant="cream" angle={-3} width={66} height={15} opacity={0.86} style={st.emptyTape} />
        <PaperSurface
          testID="history-empty"
          tone="cream"
          stitched
          elevation="md"
          radius={14}
          borderWidth={1.75}
          borderColor={PAPER.kraftRim}
          style={st.cardLedge}
          contentStyle={st.empty}
        >
          <View style={st.emptyIconPlate}>
            <Icon name="delapouite/scroll-quill" size={30} color={INK} />
          </View>
          <Text style={st.emptyTitle}>No battles yet</Text>
          <Text style={st.emptyText}>Every fight you finish is written down here, with its damage per minute.</Text>
        </PaperSurface>
      </View>
    );
  }

  const contentW = Math.max(220, Math.min(width, 560) - 56);
  const plotW = Math.max(140, contentW - CHART_AXIS_W);
  const svgH = CHART_TOP + CHART_H + CHART_BOTTOM;
  const maxDpm = Math.max(1, ...chartItems.map(c => c.battle.dpm));
  const bestScored = chartItems.reduce((m, c) => (c.battle.outcome === 'left' ? m : Math.max(m, c.battle.dpm)), 0);
  const yMax = niceMax(maxDpm);
  const yOf = (v: number) => CHART_TOP + CHART_H - (v / yMax) * CHART_H;
  const slotW = plotW / chartItems.length;
  const barW = Math.max(4, Math.min(24, slotW * 0.62));

  const selectFromChart = (item: (typeof chartItems)[number]) => {
    sfx('click');
    if (item.descIndex >= shown) setShown(Math.ceil((item.descIndex + 1) / PAGE) * PAGE);
    setOpen(prev => (prev === item.key ? null : item.key));
  };

  return (
    <>
      <View style={st.totals} testID="history-totals">
        <Total label="Battles" value={totals.battles} />
        <Total label="Knockouts" value={totals.wins} />
        <Total label="Best Damage / Min" value={totals.bestDpm} hot />
        <Total label="Biggest hit" value={totals.biggestHit} />
      </View>

      <PaperSurface
        tone="cream"
        stitched
        elevation="sm"
        radius={14}
        borderWidth={1.75}
        borderColor={PAPER.kraftRim}
        style={st.cardLedge}
        contentStyle={st.chartCard}
      >
        <View style={st.chartHead}>
          <PaperRibbon tone="cream" size="xs" notches="right" stitched label="Damage / min timeline" />
          <Text style={st.chartSub} numberOfLines={1}>
            {chartItems.length === 1 ? 'Latest fight' : `Last ${chartItems.length} · tap bar`}
          </Text>
        </View>
        <View style={{ flexDirection: 'row' }}>
          <Svg width={CHART_AXIS_W} height={svgH}>
            {[0, yMax / 2, yMax].map(v => (
              <SvgText key={v} x={CHART_AXIS_W - 6} y={yOf(v) + 4} fontSize={10} fill={MUTED} textAnchor="end">
                {Number.isInteger(v) ? v : Math.round(v)}
              </SvgText>
            ))}
          </Svg>
          <View style={{ position: 'relative', width: plotW, height: svgH }}>
            <Svg width={plotW} height={svgH} testID="history-chart" pointerEvents="none">
              {[0, yMax / 2, yMax].map(v => (
                <Line key={v} x1={0} x2={plotW} y1={yOf(v)} y2={yOf(v)} stroke={v === 0 ? INK : GRID} strokeWidth={1} />
              ))}
              {bestScored > 0 && chartItems.length > 1 && (
                <Line
                  x1={0}
                  x2={plotW}
                  y1={yOf(bestScored)}
                  y2={yOf(bestScored)}
                  stroke={MUTED}
                  strokeDasharray="3,3"
                  strokeWidth={1}
                />
              )}
              {chartItems.map((item, ci) => {
                const bx = ci * slotW + (slotW - barW) / 2;
                const yTop = yOf(item.battle.dpm);
                const bh = Math.max(2, CHART_TOP + CHART_H - yTop);
                const selected = open === item.key;
                return (
                  <Path
                    key={item.key}
                    d={barPath(bx, CHART_TOP + CHART_H - bh, barW, bh, true)}
                    fill={BAR_COLOR[item.battle.outcome]}
                    opacity={open && !selected ? 0.55 : 0.95}
                    stroke={selected ? INK : 'none'}
                    strokeWidth={selected ? 1.5 : 0}
                  />
                );
              })}
              <SvgText x={2} y={CHART_TOP + CHART_H + 14} fontSize={9} fill={MUTED} textAnchor="start">
                {chartItems.length > 1 ? 'Older' : chartItems[0].battle.levelId}
              </SvgText>
              {chartItems.length > 1 && (
                <SvgText x={plotW - 2} y={CHART_TOP + CHART_H + 14} fontSize={9} fill={MUTED} textAnchor="end">
                  Latest
                </SvgText>
              )}
            </Svg>
            {/* Native Pressable hit overlays avoid spreading RN responder handlers onto SVG DOM nodes on Web */}
            {chartItems.map((item, ci) => (
              <Pressable
                key={`hit-${item.key}`}
                testID={`history-chart-bar-${ci}`}
                accessibilityRole="button"
                accessibilityLabel={`${item.battle.levelId} vs ${item.battle.foe}, ${item.battle.dpm} damage per minute`}
                onPress={() => selectFromChart(item)}
                style={{
                  position: 'absolute',
                  left: ci * slotW,
                  top: 0,
                  width: slotW,
                  height: svgH,
                }}
              />
            ))}
          </View>
        </View>
        <View style={st.legend}>
          <LegendDot color={BAR_COLOR.won} label="Win" />
          <LegendDot color={BAR_COLOR.lost} label="Defeat" />
          <LegendDot color={BAR_COLOR.practice} label="Practice" />
          <LegendDot color={BAR_COLOR.left} label="Left" />
        </View>
      </PaperSurface>

      {battles.slice(0, shown).map((b, i) => {
        // (two battles cannot end in the same millisecond, but a key should not depend on that)
        const key = keyOf(b, battles.length - i);
        const expanded = open === key;
        const badge = b.outcome === 'won' || b.outcome === 'survived' ? null : OUTCOME[b.outcome];
        const fighterMatch = fighterDefFor(b.fighter);
        const heldWeapons = buildReplayWeapons(b.weapons, b.replay?.weaponBuilds, b.replay?.growth);
        const weapons = heldWeapons.map(w => w.name);
        const hasReplay = !!b.replay && b.replay.log.length > 1;
        const damageSplit = b.replay ? splitLogDamage(b.replay.log) : null;
        return (
          <PopIn
            key={key}
            delay={i < 8 ? staggerDelay(i, Math.min(battles.length, 8), STAGGER.card) : 0}
          >
            <View style={[st.nb3RowCard, expanded && st.cardSurfaceOpen]}>
              <NineSlicePlate
                source={expanded ? NB3_HUB_ASSETS.cardEquipped : NB3_HUB_ASSETS.cardCream}
                slice={expanded ? NB3_HUB_SLICES.cardEquipped.slice : NB3_HUB_SLICES.cardCream.slice}
                edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }}
              />
              <View style={st.cardContent}>
                <TouchableOpacity
                  testID="history-battle"
                  onPress={() => { sfx('click'); setOpen(expanded ? null : key); }}
                  activeOpacity={0.9}
                  accessibilityState={{ expanded }}
                  accessibilityLabel={`${b.levelName}, ${b.dpm} damage per minute`}
                >
                  <View style={st.row}>
                    <View style={st.portrait}>
                      {fighterMatch ? (
                        <FighterAvatar character={fighterMatch.name} size={36} animate={false} lightweight />
                      ) : (
                        <Icon name="lorc/crossed-swords" size={24} color={INK} />
                      )}
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                      <View style={st.titleRow}>
                        <Text style={st.level} numberOfLines={1}>
                          {b.outcome === 'practice' ? '' : `${b.levelId} · `}{b.levelName}
                        </Text>
                        {hasReplay && (
                          <View style={st.replayBadge}>
                            <Icon name="lorc/magnifying-glass" size={11} color={INK} noShadow />
                          </View>
                        )}
                      </View>
                      <Text style={st.sub} numberOfLines={1}>vs {b.foe} · {formatWhen(b.at, clock)}</Text>
                      <View style={st.metaRow}>
                        {badge ? (
                          <PaperRibbon
                            tone={badge.tone}
                            size="xs"
                            notches="right"
                            stitched
                            label={badge.label}
                            textStyle={st.ribbonBadgeText}
                          />
                        ) : b.stars > 0 ? (
                          <View style={st.historyStarPill} accessibilityLabel={`${b.stars} ${b.stars === 1 ? 'star' : 'stars'}`}>
                            <CraftIcon name="star" size={13} />
                            <Text style={st.historyStarText}>+{b.stars} ★</Text>
                          </View>
                        ) : (
                          <View style={st.historyClearPill} accessibilityLabel="Stage cleared">
                            <CraftIcon name="check-badge" size={13} />
                            <Text style={st.historyClearText}>CLEARED</Text>
                          </View>
                        )}
                        {b.funRating && (
                          <View
                            testID="history-fun-badge"
                            style={[st.funBadge, b.funRating === 'up' ? st.funBadgeUp : st.funBadgeDown]}
                          >
                            <Icon
                              name={b.funRating === 'up' ? 'delapouite/thumb-up' : 'delapouite/thumb-down'}
                              size={11}
                              color={COLORS.canvasWhite}
                              noShadow
                            />
                          </View>
                        )}
                        {heldWeapons.length > 0 && (
                          <View style={st.weaponIcons}>
                            {heldWeapons.slice(0, 5).map(w => (
                              <WeaponArtIcon key={w.id} weaponId={w.id} fallbackIcon={w.icon} size={22} />
                            ))}
                            {heldWeapons.length > 5 && <Text style={st.moreWeapons}>+{heldWeapons.length - 5}</Text>}
                          </View>
                        )}
                      </View>
                    </View>
                    <View style={st.score}>
                      <Text style={st.dpm}>{b.dpm.toLocaleString()}</Text>
                      <Text style={st.dpmLabel}>damage / min</Text>
                    </View>
                  </View>
                </TouchableOpacity>

              {expanded && (
                <PopIn style={st.details}>
                  <View testID="history-details" style={{ gap: 8 }}>
                    <View style={st.facts}>
                      <Fact label="Damage" value={b.damage.toLocaleString()} />
                      <Fact label="Biggest hit" value={`${b.biggestHit}`} />
                      {(b.peakBaseDamage ?? 0) > 0 && (
                        <Fact testID="history-peak-base" label="Best Base Hit" value={`${Math.round(b.peakBaseDamage!)}`} />
                      )}
                      <Fact label="Matches" value={`${b.sets}`} />
                      <Fact label="Mistakes" value={`${b.mistakes}`} />
                      <Fact label="Fight clock" value={formatDuration(b.durationMs)} />
                      {b.coins > 0 && <Fact label="Coins" value={`+${b.coins}`} />}
                      {(b.evosTriggered ?? b.evolutions) > 0 && (
                        <Fact testID="history-evos" label="Evolutions" value={`${b.evosTriggered ?? b.evolutions}`} />
                      )}
                    </View>

                    {b.replay && b.replay.totalDamage > 0 && (
                      <BattleDamageStory
                        story={buildDamageStoryFromReplay(b.replay)}
                        weaponBuilds={b.replay.weaponBuilds}
                        equippedEvolutions={b.replay.equippedEvolutions}
                        unlockedEvolutionIds={save?.unlockedWeaponEvolutions}
                        evolutionUnlockContext={b.levelId.startsWith('spire-') ? 'summit' : 'adventure'}
                        defaultExpanded
                        startDelayMs={80}
                        active={expanded}
                        reduced={reducedMotion}
                        muted
                        testID="history-damage-story"
                      />
                    )}

                    {damageSplit && b.replay && b.replay.totalDamage > 0 && (
                      <DamageSplitBar
                        totals={damageSplit}
                        totalDamage={b.replay.totalDamage}
                        showLegend
                        testID="history-damage-split"
                      />
                    )}

                    <Text style={st.sub}>
                      {b.fighter}{weapons.length > 0 ? ` with ${weapons.join(', ')}` : ', no weapons'}
                    </Text>

                    {onRateBattle && (
                      <RoundFunPrompt
                        compact
                        title="Was this round fun?"
                        rating={b.funRating ?? null}
                        tags={b.funTags ?? []}
                        onChange={(rating, tags) => onRateBattle(b, rating, tags)}
                        testIDPrefix="history-fun"
                      />
                    )}

                    {hasReplay ? (
                      <View style={st.historyActionRow}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <StitchedButton
                            testID="history-replay"
                            label="Detailed Game View"
                            icon="lorc/magnifying-glass"
                            variant="gold"
                            size="sm"
                            fullWidth
                            onPress={() => {
                              sfx('click');
                              setReplay({ data: b.replay!, fightId: b.fightId ?? b.replay?.fightId });
                            }}
                          />
                        </View>
                        {b.fightId && (
                          <StitchedButton
                            testID="history-copy-id"
                            label={copiedIdKey === key ? 'Copied ID!' : 'Copy ID'}
                            icon={copiedIdKey === key ? 'lorc/checked-shield' : 'delapouite/ticket'}
                            variant={copiedIdKey === key ? 'teal' : 'cream'}
                            size="sm"
                            onPress={() => {
                              void handleCopyBattleId(key, b.fightId!);
                            }}
                          />
                        )}
                      </View>
                    ) : (
                      <>
                        {b.fightId && (
                          <StitchedButton
                            testID="history-copy-id"
                            label={copiedIdKey === key ? 'Copied ID!' : 'Copy Game ID'}
                            icon={copiedIdKey === key ? 'lorc/checked-shield' : 'delapouite/ticket'}
                            variant={copiedIdKey === key ? 'teal' : 'cream'}
                            size="sm"
                            onPress={() => {
                              void handleCopyBattleId(key, b.fightId!);
                            }}
                          />
                        )}
                        {heldWeapons.length > 0 && (
                          <View style={st.legacyGear} testID="history-legacy-gear">
                            {heldWeapons.map(w => (
                              <WeaponExplainer
                                key={w.id}
                                weapon={w}
                                evolutionMode={(save?.unlockedWeaponEvolutions?.length ?? 0) > 0 ? 'preview' : 'none'}
                                equippedEvolutionId={b.equippedEvolutions?.[w.id] ?? null}
                                unlockedEvolutionIds={save?.unlockedWeaponEvolutions}
                                evolutionUnlockContext={b.levelId.startsWith('spire-') ? 'summit' : 'adventure'}
                                saveContext={save ?? undefined}
                                beltSynergyIds={beltSynergyAttrSet(b.weapons, w.id)}
                              />
                            ))}
                          </View>
                        )}
                      </>
                    )}
                  </View>
                </PopIn>
              )}
              </View>
            </View>
          </PopIn>
        );
      })}

      {battles.length > shown && (
        <StitchedButton
          testID="history-more"
          size="sm"
          variant="cream"
          fullWidth
          label={`Show older battles (${battles.length - shown} more)`}
          onPress={() => setShown(n => n + PAGE)}
        />
      )}

      <FightReplay
        replay={replay?.data}
        fightId={replay?.fightId}
        save={save}
        visible={replay !== null}
        onClose={() => setReplay(null)}
      />
    </>
  );
};

const LegendDot: React.FC<{ color: string; label: string }> = ({ color, label }) => (
  <View style={st.legendItem}>
    <View style={[st.legendSwatch, { backgroundColor: color }]} />
    <Text style={st.legendText}>{label}</Text>
  </View>
);

const Total: React.FC<{ label: string; value: number; hot?: boolean }> = ({ label, value, hot }) => (
  <PaperSurface
    tone={hot ? 'gold' : 'cream'}
    stitched
    stitchInset={3}
    elevation="sm"
    radius={10}
    borderWidth={1.5}
    borderColor={hot ? PAPER.goldEdge : PAPER.kraftRim}
    style={st.totalOuter}
    contentStyle={st.total}
  >
    <Text style={st.totalValue} numberOfLines={1}>{value.toLocaleString()}</Text>
    <Text style={st.totalLabel} numberOfLines={2}>{label}</Text>
  </PaperSurface>
);

const Fact: React.FC<{ label: string; value: string; testID?: string; active?: boolean; onPress?: () => void }> = ({ label, value, testID, active, onPress }) => {
  if (onPress) {
    return (
      <TouchableOpacity
        testID={testID}
        style={[st.fact, st.factButton, active && { backgroundColor: PAPER.gold }]}
        onPress={onPress}
        activeOpacity={0.75}
        accessibilityRole="button"
      >
        <Text style={st.factValue}>{value}</Text>
        <Text style={st.factLabel}>{label}</Text>
      </TouchableOpacity>
    );
  }
  return (
    <View style={st.fact} testID={testID}>
      <Text style={st.factValue}>{value}</Text>
      <Text style={st.factLabel}>{label}</Text>
    </View>
  );
};

const st = StyleSheet.create({
  nb3RowCard: {
    position: 'relative',
    borderRadius: 13,
    ...PAPER_SHADOW.sm,
  },
  emptyHost: { position: 'relative', marginTop: 10 },
  emptyTape: { position: 'absolute', top: -6, alignSelf: 'center', zIndex: 20 },
  empty: { alignItems: 'center', gap: 8, padding: 22 },
  emptyIconPlate: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.5,
    borderColor: '#D6C4A6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 17, color: INK },
  emptyText: { fontFamily: BODY_FONT, fontSize: 12.5, color: PAPER.inkMuted, textAlign: 'center', lineHeight: 18 },
  totals: { flexDirection: 'row', gap: 6 },
  totalOuter: { flex: 1, minWidth: 0, borderBottomWidth: 3, borderBottomColor: PAPER.kraftRim },
  total: { alignItems: 'center', paddingVertical: 8, paddingHorizontal: 4, gap: 1 },
  totalValue: { fontFamily: MONO_FONT, fontWeight: '900', fontSize: 17, color: INK, fontVariant: ['tabular-nums'], flexShrink: 1 },
  totalLabel: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '800', color: PAPER.inkMuted, textAlign: 'center', flexShrink: 1 },
  cardLedge: { borderBottomWidth: 3.5, borderBottomColor: PAPER.kraftRim },
  cardSurfaceOpen: { borderBottomColor: PAPER.goldEdge },
  cardContent: { padding: 12, gap: 8 },
  chartCard: { padding: 13, gap: 8 },
  chartHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  chartSub: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: MUTED, flexShrink: 1 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingTop: 2 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendSwatch: { width: 8, height: 8, borderRadius: 2.5 },
  legendText: { fontFamily: BODY_FONT, fontSize: 10, fontWeight: '700', color: MUTED },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  replayBadge: {
    backgroundColor: '#FBF0C9',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#D6B15B',
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 1 },
  ribbonBadgeText: { fontSize: 9.5, letterSpacing: 0.7 },
  weaponIcons: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  moreWeapons: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '800', color: MUTED, marginLeft: 2 },
  portrait: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.75,
    borderColor: PAPER.kraftRim,
    backgroundColor: PAPER.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    ...PAPER_SHADOW.sm,
  },
  level: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 14, color: INK },
  sub: { fontFamily: BODY_FONT, fontSize: 11.5, color: PAPER.inkMuted, flexShrink: 1 },
  funBadge: {
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  funBadgeUp: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  funBadgeDown: { backgroundColor: PAPER.terracotta, borderColor: '#8F360F' },
  score: { alignItems: 'flex-end', flexShrink: 0 },
  dpm: { fontFamily: MONO_FONT, fontWeight: '900', fontSize: 21, color: INK, fontVariant: ['tabular-nums'] },
  dpmLabel: { fontFamily: DISPLAY_FONT, fontSize: 9, fontWeight: '800', letterSpacing: 0.5, color: PAPER.inkSoft, textTransform: 'uppercase' },
  details: { gap: 8, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#D6C4A6', paddingTop: 9 },
  historyActionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  legacyGear: { gap: 6, marginTop: 2 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fact: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D6C4A6',
    paddingHorizontal: 8,
    paddingVertical: 5,
    alignItems: 'center',
    minWidth: 62,
  },
  factButton: { borderWidth: 1.5, borderColor: PAPER.kraftRim },
  factValue: { fontFamily: MONO_FONT, fontWeight: '900', fontSize: 13.5, color: INK, fontVariant: ['tabular-nums'] },
  factLabel: { fontFamily: BODY_FONT, fontSize: 9.5, fontWeight: '700', color: PAPER.inkMuted },
  historyStarPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FCE8A6',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  historyStarText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  historyClearPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#D6EFE7',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAPER.teal,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  historyClearText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: PAPER.tealDark,
    letterSpacing: 0.4,
  },
});

export default BattleHistory;
