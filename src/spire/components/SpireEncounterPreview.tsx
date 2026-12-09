/**
 * Starfall Summit — Adventure-Style Pre-Fight Briefing Screen (`Briefing` | `Weapon Belt`).
 *
 * Reuses `BattleBriefingChrome` so Adventure Mode (`LevelPreview`) and Starfall Summit
 * share the exact same header, gliding folder tabs, rule pills, goal cards, loadout
 * summary, and sticky footer chrome.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { G, Line, Path, Polygon, Svg } from 'react-native-svg';
import Icon from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import {
  CraftIcon,
  ManilaTabs,
  PaperRibbon,
  PaperSurface,
  PaperTextureLayer,
  StitchedButton,
  WashiTape,
  type ManilaTabItem,
} from '@/components/papercraft';
import { sfx } from '@/audio';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { useColorblind } from '@/utils/cardColors';
import { formatParryCounterMeta } from '@/utils/cardVisuals';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { formatRemainingTime } from '@/utils/timeFormat';
import { formatVsFoe } from '@/adventure/battleLabels';
import { getBiome } from '@/adventure/data/biomes';
import { foeDisplay } from '@/adventure/data/foes';
import { PARRY_RULES, parryPenaltyText } from '@/adventure/data/parry';
import { BIOME_BACKDROP_ASSETS } from '@/adventure/components/StageBackdrop';
import { beltSynergyAttrSet, summarizeBeltSynergies } from '@/adventure/ui/synergyMeta';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import {
  BATTLE_ATTR_ICONS,
  BATTLE_BRIEFING_STYLES,
  BattleBriefingFooter,
  BattleGoalCard,
  BattleGoalsHeader,
  BattleLoadoutSummaryCard,
  formatBattleAttributes,
  type LoadoutSummarySlot,
} from '@/adventure/components/BattleBriefingChrome';
import {
  FighterPassivesList,
  FoeAbilityCard,
  HazardNotices,
  ShadingSurgeNotice,
  SkillNodeRow,
  WeaponChip,
} from '@/adventure/components/SharedCards';
import { PopIn, Skulls } from '@/adventure/components/ui';
import type { BiomeId, ParrySpec } from '@/adventure/types';
import { SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
import {
  buildSpireWeaponBuilds,
  scaleFoeHpForParty,
  spireEncounterLoadout,
  spireEquippedEvolutions,
  spireHeldWeapons,
} from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS, shouldOfferScalingPassiveDraft } from '../engine/runState';
import type { SpireCoopReadyBarrier, SpireEncounter, SpireRun } from '../types';
import { SpireStatPop, SpireTactilePressable } from './SpireMotion';

const SUMMIT_ATTRIBUTES = ['shape', 'color', 'number'] as const;

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_SVG_CANOPY = isSvgEl(Svg) && isSvgEl(Path) && isSvgEl(G);
const HAS_SVG_SPARK = isSvgEl(Svg) && isSvgEl(Polygon);
const HAS_SVG_LINE = isSvgEl(Line);

interface HeaderFoliagePalette {
  deep: string;
  mid: string;
  light: string;
  vein: string;
  shadow: string;
}

const HEADER_FOLIAGE_PALETTES: Record<BiomeId, HeaderFoliagePalette> = {
  woods: { deep: '#3E6244', mid: '#5D8755', light: '#8BB06B', vein: '#304F35', shadow: '#172719' },
  meadow: { deep: '#4E7D52', mid: '#72A362', light: '#A3C87B', vein: '#3A623E', shadow: '#1B301E' },
  canyon: { deep: '#7A4933', mid: '#A86B49', light: '#CFA06E', vein: '#5D3321', shadow: '#2C170D' },
  peaks: { deep: '#435F76', mid: '#63839C', light: '#99B8CC', vein: '#2F4659', shadow: '#172430' },
  summit: { deep: '#322C54', mid: '#4D447B', light: '#7A6EAD', vein: '#221D3B', shadow: '#110E22' },
};

/** Lush layered sage/olive cut-paper leafy botanical sprigs & canopy shadows framing the Foe header. */
function renderLeafSprig(
  key: string,
  x: number,
  y: number,
  scale: number,
  angleDeg: number,
  fill: string,
  vein: string,
  shadow: string,
): React.ReactNode {
  const leafSet = [
    'M 0 0 Q 22 -14 48 -8 Q 28 10 0 0 Z',
    'M 12 -4 Q 10 -28 32 -38 Q 36 -16 12 -4 Z',
    'M 18 2 Q 36 18 58 14 Q 44 -4 18 2 Z',
    'M 34 -6 Q 48 -28 72 -26 Q 62 -4 34 -6 Z',
    'M 42 -2 Q 66 -8 86 6 Q 60 16 42 -2 Z',
  ].join(' ');
  const stem = 'M -4 2 Q 34 -4 78 -2';
  return (
    <G key={key} transform={`translate(${x}, ${y}) rotate(${angleDeg}) scale(${scale})`}>
      <Path d={leafSet} fill={shadow} fillOpacity={0.22} transform="translate(2.5, 4)" />
      <Path d={leafSet} fill={fill} stroke={vein} strokeOpacity={0.35} strokeWidth={0.9} strokeLinejoin="round" />
      <Path d={stem} fill="none" stroke={vein} strokeOpacity={0.55} strokeWidth={1.6} strokeLinecap="round" />
    </G>
  );
}

/** Dusty denim-blue cloth paper swallowtail ribbon for Summit Bonus Challenge rewards (`t4_out_03.jpg`). */
const DenimChallengeRibbon: React.FC<{ label: string }> = ({ label }) => (
  <View style={st.denimRibbonHost}>
    {HAS_SVG_SPARK && (
      <View pointerEvents="none" style={st.denimRibbonNotch}>
        <Svg width={10} height={24} viewBox="0 0 10 24" preserveAspectRatio="none">
          <Polygon
            points="0,0 10,0 10,24 0,24 5.5,12"
            fill="#5B7A99"
            stroke="#435E7A"
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
          <Polygon points="8,1 10,1 10,23 8,23" fill="#5B7A99" />
        </Svg>
      </View>
    )}
    <View style={st.denimRibbonBody}>
      <View pointerEvents="none" style={st.denimStitchTop} />
      <View pointerEvents="none" style={st.denimStitchBottom} />
      <Text style={st.challengeRewardText} numberOfLines={1}>
        {label}
      </Text>
    </View>
  </View>
);

/** 4-point cut-paper golden sparkles + crisp radial sun ticks flanking the sculpted Parry Card (`t4_out_03.jpg`). */
const ParryCornerSparkles: React.FC<{ side: 'left' | 'right' }> = ({ side }) =>
  HAS_SVG_SPARK ? (
    <View
      pointerEvents="none"
      style={side === 'left' ? st.parrySparkLeft : st.parrySparkRight}
    >
      <Svg width={20} height={46} viewBox="0 0 20 46">
        {HAS_SVG_LINE && (
          <>
            <Line
              x1={side === 'left' ? 14 : 6}
              y1={8}
              x2={side === 'left' ? 8 : 12}
              y2={3}
              stroke="#E6AA2C"
              strokeWidth={1.6}
              strokeLinecap="round"
            />
            <Line
              x1={side === 'left' ? 14 : 6}
              y1={38}
              x2={side === 'left' ? 8 : 12}
              y2={43}
              stroke="#E6AA2C"
              strokeWidth={1.6}
              strokeLinecap="round"
            />
          </>
        )}
        <Polygon
          points="10,7 11.8,12.4 17.2,14.2 11.8,16 10,21.4 8.2,16 2.8,14.2 8.2,12.4"
          fill="#F7D560"
          stroke="#A87012"
          strokeWidth={1}
          strokeLinejoin="round"
        />
        <Polygon
          points="10,27 11.1,30.2 14.3,31.3 11.1,32.4 10,35.6 8.9,32.4 5.7,31.3 8.9,30.2"
          fill="#FFE88A"
          stroke="#A87012"
          strokeWidth={0.9}
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  ) : null;

const shortParryPenaltyLabel = (spec: ParrySpec): string => {
  const full = parryPenaltyText(spec.penalty, spec.penaltyAmount);
  if (spec.penalty === 'heart') return `−${spec.penaltyAmount ?? 1}♥`;
  if (spec.penalty === 'time') return `−${spec.penaltyAmount ?? 8}s`;
  if (spec.penalty === 'glancing') return 'glancing';
  return full.replace(/^Unparried:\s*/i, '').replace('non-lethal', "won't KO");
};

const formatParryCounterAction = (label: string): string => {
  const trimmed = label.trim();
  const article = /^[aeiou]/i.test(trimmed) ? 'an' : 'a';
  return /match$/i.test(trimmed)
    ? `Make ${article} ${trimmed}`
    : `Make ${article} ${trimmed} match`;
};

/** Spacious Summit Briefing top metadata strip + right-aligned stitched swallowtail `3 traits` tag (`t4_out_03.jpg`). */
const SummitMetaRibbon: React.FC<{
  timerText: string;
  heartsText: string;
}> = ({ timerText, heartsText }) => (
  <View
    style={st.metaStripWrap}
    accessibilityLabel={`${timerText}, ${heartsText}, ${formatBattleAttributes(SUMMIT_ATTRIBUTES)}`}
  >
    <View style={st.metaLeftGroup}>
      <View style={st.metaItem}>
        <Icon name="lorc/stopwatch" size={14} color={PAPER.ink} noShadow />
        <Text style={st.metaItemText} numberOfLines={1}>
          {timerText}
        </Text>
      </View>
      <Text style={st.metaDot}>•</Text>
      <View style={st.metaItem}>
        <CraftIcon name="heart" size={14} />
        <Text style={st.metaItemText} numberOfLines={1}>
          {heartsText}
        </Text>
      </View>
    </View>

    <View style={st.traitsRibbonHost}>
      {HAS_SVG_SPARK && (
        <View pointerEvents="none" style={st.traitsRibbonNotch}>
          <Svg width={9} height={24} viewBox="0 0 9 24" preserveAspectRatio="none">
            <Polygon
              points="0,0 9,0 9,24 0,24 4.8,12"
              fill={PAPER.cream}
              stroke="#C9B38F"
              strokeWidth={1.1}
              strokeLinejoin="round"
            />
            <Polygon points="7,1 9,1 9,23 7,23" fill={PAPER.cream} />
          </Svg>
        </View>
      )}
      <View style={st.traitsRibbonBody}>
        <View pointerEvents="none" style={st.traitsRibbonStitch} />
        <View style={st.traitsIconRow}>
          {SUMMIT_ATTRIBUTES.map(a => (
            <Icon key={a} name={BATTLE_ATTR_ICONS[a]} size={12} color="#3A2B20" noShadow />
          ))}
        </View>
        <Text style={st.traitsRibbonText} numberOfLines={1}>
          {`${SUMMIT_ATTRIBUTES.length} traits`}
        </Text>
      </View>
    </View>
  </View>
);

/** Sculpted layered golden-cream cardstock Parry Showcase Card with directional `→ COUNTER: ... ←` pill (`t4_out_03.jpg`). */
const SummitParryCard: React.FC<{
  spec: ParrySpec;
  isNew: boolean;
  testID?: string;
}> = ({ spec, isNew, testID = 'spire-preview-parry' }) => {
  const colorblind = useColorblind();
  const [expanded, setExpanded] = useState<boolean>(isNew);

  useEffect(() => {
    setExpanded(isNew);
  }, [isNew, spec.attackName]);

  const meta = formatParryCounterMeta(spec.counter, colorblind);
  const isSpecific = spec.counter.kind !== 'any';
  const windupSec = Math.round(spec.windupMs / 1000);
  const penaltyShort = shortParryPenaltyLabel(spec);
  const staggerBonusPct = Math.round((PARRY_RULES.staggerDamageMult - 1) * 100);
  const helperCopy = isSpecific
    ? `${formatParryCounterAction(meta.label)} during wind-up to Parry — Gold Zone stuns (+${staggerBonusPct}% & +${PARRY_RULES.staggerFlatBonus} bonus damage)!`
    : `Match inside the Gold Zone for a PERFECT Parry — stuns the enemy so your next hits deal +${staggerBonusPct}% and +${PARRY_RULES.staggerFlatBonus} bonus damage!`;

  return (
    <View style={st.parryCardHost}>
      <ParryCornerSparkles side="left" />
      <ParryCornerSparkles side="right" />
      <TouchableOpacity
        testID={testID}
        onPress={() => {
          sfx('click');
          setExpanded(v => !v);
        }}
        activeOpacity={0.86}
        hitSlop={{ top: 4, bottom: 4, left: 0, right: 0 }}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${spec.attackName}, ${windupSec} seconds, ${penaltyShort}, Counter: ${meta.shortLabel}. Tap to ${expanded ? 'hide' : 'show'} parry details`}
        style={st.parryCardPlaque}
      >
        <View style={st.parryCardFace}>
          <View pointerEvents="none" style={st.parryCardStitch} />
          <View style={st.parryHeaderRow}>
            <View style={st.parryLeftCol}>
              <View style={st.parryTitleLine}>
                <Icon name={spec.icon} size={15} color={isSpecific ? meta.color : '#C66A12'} noShadow />
                {isNew && (
                  <View testID="parry-new-badge" style={st.parryNewPill}>
                    <Text style={st.parryNewPillText}>NEW</Text>
                  </View>
                )}
                <Text style={st.parryTitle} numberOfLines={1}>
                  {spec.attackName}
                </Text>
              </View>
              <Text style={st.parryMetaSub} numberOfLines={1}>
                {windupSec}s · {penaltyShort}
              </Text>
            </View>

            <View
              style={[
                st.parryCounterPill,
                isSpecific && { borderColor: meta.color, backgroundColor: PAPER.cream },
              ]}
            >
              <View
                pointerEvents="none"
                style={[
                  st.parryCounterStitch,
                  { borderColor: isSpecific ? 'rgba(92, 68, 44, 0.28)' : 'rgba(146, 100, 18, 0.55)' },
                ]}
              />
              <Text
                style={[
                  st.parryCounterText,
                  isSpecific && { color: meta.color },
                ]}
                numberOfLines={1}
              >
                {`→ COUNTER: ${meta.shortLabel} ←`}
              </Text>
            </View>
          </View>

          {expanded && (
            <View style={st.parryDetailWrap}>
              <Text style={st.parryHelperText}>{helperCopy}</Text>
            </View>
          )}
        </View>
      </TouchableOpacity>
    </View>
  );
};

/** Calm Summit Gear Belt inline panel: understated cream selector bar + seam-embedded `MY BELT` label + torn-edge `WeaponExplainer` hero (`t4_out_04.jpg`). */
const SummitGearBelt: React.FC<{
  run: SpireRun;
  onReorder?: (fromIndex: number, toIndex: number) => void;
  onSelectEvolution?: (weaponId: string, evoId: string) => void;
}> = ({ run, onReorder, onSelectEvolution }) => {
  const [inspectId, setInspectId] = useState<string | null>(() => run.weapons[0] ?? null);
  const held = useMemo(() => spireHeldWeapons(run), [run]);
  const builds = useMemo(() => buildSpireWeaponBuilds(run), [run]);
  const equippedEvos = useMemo(() => spireEquippedEvolutions(run), [run]);
  const labTier = run.upgrades?.evolution_lab ?? 0;

  useEffect(() => {
    if (inspectId && !run.weapons.includes(inspectId)) {
      setInspectId(run.weapons[0] ?? null);
    }
  }, [inspectId, run.weapons]);

  if (held.length === 0) return null;

  const understudyIdx = run.weapons.indexOf('understudy');
  const hasUnderstudy = understudyIdx >= 0;
  const showReorder = Boolean(onReorder) && hasUnderstudy && held.length > 1;
  const understudyTarget = understudyIdx > 0 ? held[understudyIdx - 1] : null;
  const inspected = held.find(w => w.id === inspectId) ?? null;
  const isFull = held.length >= MAX_SUMMIT_WEAPONS;
  const testIDPrefix = 'spire-preview-belt';
  const beltLabel = hasUnderstudy
    ? `MY BELT · REORDER (${held.length}/${MAX_SUMMIT_WEAPONS})`
    : `MY BELT (${held.length}/${MAX_SUMMIT_WEAPONS})`;

  return (
    <View style={st.beltSectionWrap} testID={testIDPrefix}>
      {/* Embedded cream section tag straddling the top dashed seam line (`t4_out_04.jpg`) */}
      <View style={st.beltSeamHeaderRow}>
        <View style={st.beltSeamTag}>
          <Text style={st.beltSeamTitle} numberOfLines={1}>
            {beltLabel}
          </Text>
          {isFull && (
            <View style={st.beltFullPill} testID={`${testIDPrefix}-full-badge`}>
              <Text style={st.beltFullPillText}>FULL</Text>
            </View>
          )}
        </View>
        {showReorder && (
          <Text style={st.beltOrderHint} numberOfLines={1}>
            Order matters for Understudy
          </Text>
        )}
      </View>

      {hasUnderstudy && (
        <View style={st.beltUnderstudyBanner} testID={`${testIDPrefix}-understudy-note`}>
          <Text style={st.beltUnderstudyText}>
            {understudyTarget
              ? `Understudy is copying ${understudyTarget.name} (to its left).`
              : 'Understudy is first in belt — move it right ▶ to copy a weapon!'}
          </Text>
        </View>
      )}

      {/* Calm cream-tan weapon selector bar(s) so expanded WeaponExplainer below stays the clear visual hero */}
      <View style={st.beltList}>
        {held.map((w, i) => {
          const lv = run.weaponLevels[w.id] ?? 1;
          const isInspected = inspected?.id === w.id;
          const isCopiedTarget = understudyIdx > 0 && i === understudyIdx - 1;
          return (
            <SpireStatPop key={`${w.id}-${i}`} value={`${w.id}-${i}`}>
              <View
                style={[
                  st.calmBeltRow,
                  isInspected && st.calmBeltRowSelected,
                  isCopiedTarget && st.calmBeltRowCopied,
                ]}
              >
                {showReorder && <Text style={st.beltSlotNum}>{i + 1}</Text>}
                <View style={st.beltChipFlex}>
                  <WeaponChip
                    testID={`${testIDPrefix}-weapon-${w.id}`}
                    weapon={w}
                    level={lv}
                    active={false}
                    style={[st.calmBeltChip, isInspected && st.calmBeltChipInspected]}
                    onPress={() => {
                      sfx('click');
                      setInspectId(prev => (prev === w.id ? null : w.id));
                    }}
                  />
                </View>

                {isCopiedTarget && (
                  <View style={st.beltCopiedPill} testID={`${testIDPrefix}-copied-target`}>
                    <Text style={st.beltCopiedPillText}>COPIED</Text>
                  </View>
                )}

                {showReorder && onReorder && (
                  <View style={st.beltMoveGroup}>
                    <SpireTactilePressable
                      testID={`${testIDPrefix}-left-${i}`}
                      small
                      disabled={i === 0}
                      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                      onPress={() => {
                        sfx('click');
                        onReorder(i, i - 1);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${w.name} left`}
                      style={[st.beltMoveBtn, i === 0 && st.beltBtnDisabled]}
                    >
                      <Text style={st.beltMoveText}>◀</Text>
                    </SpireTactilePressable>
                    <SpireTactilePressable
                      testID={`${testIDPrefix}-right-${i}`}
                      small
                      disabled={i === held.length - 1}
                      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                      onPress={() => {
                        sfx('click');
                        onReorder(i, i + 1);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${w.name} right`}
                      style={[st.beltMoveBtn, i === held.length - 1 && st.beltBtnDisabled]}
                    >
                      <Text style={st.beltMoveText}>▶</Text>
                    </SpireTactilePressable>
                  </View>
                )}
              </View>
            </SpireStatPop>
          );
        })}
      </View>

      {/* Single WeaponExplainer Hero Card (strictly reuses WeaponExplainer.tsx!) */}
      {inspected && (
        <PopIn key={inspected.id}>
          <WeaponExplainer
            weapon={inspected}
            build={builds[inspected.id]}
            defaultOpen
            evolutionMode={onSelectEvolution ? 'select' : 'preview'}
            unlockedEvolutionIds={run.unlockedEvolutions}
            allEvolutionsUnlocked={false}
            evolutionUnlockContext="summit"
            showEvolutionsWhenClosed
            equippedEvolutionId={equippedEvos[inspected.id]}
            beltSynergyIds={beltSynergyAttrSet(run.weapons, inspected.id)}
            evolutionLabTier={labTier}
            onSelectEvolution={onSelectEvolution}
          />
        </PopIn>
      )}
    </View>
  );
};

interface Props {
  run: SpireRun;
  encounter: SpireEncounter;
  coopReady?: SpireCoopReadyBarrier;
  onFight: () => void;
  onInspectBuild: () => void;
  onReorderWeapon?: (fromIndex: number, toIndex: number) => void;
  onSelectEvolution?: (weaponId: string, evoId: string) => void;
  onBack?: () => void;
}

type PreviewTab = 'briefing' | 'gear';

const SpireEncounterPreview: React.FC<Props> = ({
  run,
  encounter,
  coopReady,
  onFight,
  onInspectBuild,
  onReorderWeapon,
  onSelectEvolution,
  onBack,
}) => {
  const textScale = useTextScale();
  const { width: winW, height: winH } = useWindowDimensions();
  const isShortLandscape = winH > 0 && winH < 500;
  const wideFrame = winW > 540;
  const [tab, setTab] = useState<PreviewTab>('briefing');
  const biome = getBiome(encounter.biome);
  const foeDef = encounter.foes[0];
  const foe = foeDisplay(foeDef);
  const foeTaunt = foeDef.taunt;
  const displayFoeHp = scaleFoeHpForParty(foeDef.hp, run.coopPartySize ?? 1);
  const loadout = useMemo(() => spireEncounterLoadout(run, encounter), [run, encounter]);
  const isFinalCampaignBoss = encounter.kind === 'boss' && run.act === 1 && !run.endless;
  const heldWeapons = useMemo(() => spireHeldWeapons(run), [run]);
  const beltSynergies = useMemo(() => summarizeBeltSynergies(run.weapons), [run.weapons]);
  const armedEvoCount = useMemo(
    () => Object.keys(spireEquippedEvolutions(run)).length,
    [run]
  );
  const isFirstSpecificCounter =
    encounter.parry.counter.kind !== 'any' && !run.seenSpecificCounter;
  const challenges = encounter.challenges ?? [];

  const summarySlots = useMemo<LoadoutSummarySlot[]>(
    () =>
      Array.from({ length: MAX_SUMMIT_WEAPONS }, (_, i) => ({
        key: i,
        testID: `spire-preview-slot-${i}`,
        weapon: heldWeapons[i],
        onPress: () => setTab('gear'),
      })),
    [heldWeapons]
  );

  const scrollRef = useRef<ScrollView | null>(null);
  const hasParryPreview = Boolean(encounter.parry);
  useAutoSpotlight({
    tourId: 'spire_encounter_preview',
    speaker: run.fighter,
    enabled: !coopReady && tab === 'briefing' && hasParryPreview,
    delayMs: 360,
    dismissWhenDisabled: true,
    dismissOnUnmount: true,
  });

  const fightBtnLabel = coopReady
    ? coopReady.localReady && !coopReady.allyReady
      ? `Waiting for ${coopReady.allyName}…`
      : coopReady.allyReady
        ? 'Fight Together Now!'
        : 'Ready to Fight!'
    : encounter.kind === 'boss'
      ? 'Challenge Boss!'
      : 'Fight!';

  const fightDisabled = Boolean(coopReady && coopReady.localReady && !coopReady.allyReady);

  const hasUnderstudy = run.weapons.includes('understudy');
  const eyebrow =
    encounter.kind === 'boss'
      ? run.endless
        ? `ENDLESS ACT ${run.act} BOSS`
        : 'FINAL SUMMIT BOSS'
      : encounter.kind === 'elite'
        ? 'ELITE ENCOUNTER'
        : `FLOOR ${run.floor} · ${biome.name.toUpperCase()}`;

  const offersPassiveDraft =
    encounter.kind === 'elite' ||
    encounter.kind === 'boss' ||
    (encounter.kind === 'skirmish' && (run.stats.skirmishesWon + 1) % 2 === 1);

  const biomeBackdrop = BIOME_BACKDROP_ASSETS[encounter.biome] ?? BIOME_BACKDROP_ASSETS.woods;
  const foliage = HEADER_FOLIAGE_PALETTES[encounter.biome] ?? HEADER_FOLIAGE_PALETTES.woods;
  const isLightCanopy = encounter.biome === 'woods' || encounter.biome === 'meadow';
  const isWaitingAlly = Boolean(coopReady && coopReady.localReady && !coopReady.allyReady);
  const foeMood = encounter.kind === 'boss' ? 'enraged' : 'menacing';

  const folderTabs = useMemo<readonly ManilaTabItem[]>(
    () => [
      {
        key: 'briefing',
        label: 'Briefing',
        icon: 'lorc/open-book',
        testID: 'spire-preview-tab-briefing',
      },
      {
        key: 'gear',
        label: `My Gear (${run.weapons.length}/${MAX_SUMMIT_WEAPONS})`,
        icon: 'lorc/gems',
        testID: 'spire-preview-tab-gear',
      },
    ],
    [run.weapons.length]
  );

  const handleSelectFolderTab = (nextKey: string) => {
    if (nextKey === tab) return;
    sfx('click');
    setTab(nextKey as PreviewTab);
  };

  return (
    <View style={[st.root, { backgroundColor: foliage.mid }]} testID="spire-encounter-preview">
      {/* Unobstructed Lush Layered Cut-Paper Biome Forest Canopy behind Foe Header (`t4_out_04.jpg`) */}
      <View pointerEvents="none" style={st.biomeBackdropWrap}>
        <Image
          source={biomeBackdrop}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
          style={st.biomeBackdropImg}
        />
        <View
          style={[
            st.biomeBackdropVeil,
            { backgroundColor: isLightCanopy ? '#C2D2A3' : foliage.mid, opacity: isLightCanopy ? 0.72 : 0.44 },
          ]}
        />
        {HAS_SVG_CANOPY && (
          <Svg width="100%" height="100%" viewBox="0 0 380 200" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
            {/* Sunlit cream-sage center wash behind foe title for effortless high contrast (`t4_out_04.jpg`) */}
            {isLightCanopy && (
              <Path d="M 88 0 L 306 0 L 292 140 L 82 140 Z" fill="#DDE6C6" fillOpacity={0.58} />
            )}
            {/* Soft canopy shadow framing at far left & right edges */}
            <Path
              d="M 0 0 L 122 0 Q 82 54 0 104 Z"
              fill={foliage.shadow}
              fillOpacity={0.16}
              transform="translate(2, 4)"
            />
            <Path d="M 0 0 L 122 0 Q 82 54 0 104 Z" fill={foliage.deep} fillOpacity={0.48} />
            <Path
              d="M 380 0 L 254 0 Q 298 66 380 118 Z"
              fill={foliage.shadow}
              fillOpacity={0.18}
              transform="translate(-2, 4)"
            />
            <Path d="M 380 0 L 254 0 Q 298 66 380 118 Z" fill={foliage.deep} fillOpacity={0.56} />

            {/* Layered cut-paper botanical leaf sprays cascading organically across canopy */}
            {renderLeafSprig('leaf-l1', -14, 16, 1.1, 22, foliage.deep, foliage.vein, foliage.shadow)}
            {renderLeafSprig('leaf-l2', -12, 68, 0.96, 38, foliage.mid, foliage.vein, foliage.shadow)}
            {renderLeafSprig('leaf-l3', 10, -6, 0.86, 54, foliage.light, foliage.vein, foliage.shadow)}
            {renderLeafSprig('leaf-r1', 392, 14, 1.16, 158, foliage.deep, foliage.vein, foliage.shadow)}
            {renderLeafSprig('leaf-r2', 388, 66, 1.04, 140, foliage.mid, foliage.vein, foliage.shadow)}
            {renderLeafSprig('leaf-r3', 356, -4, 0.94, 126, foliage.light, foliage.vein, foliage.shadow)}
            {renderLeafSprig('leaf-r4', 324, 4, 0.76, 146, foliage.light, foliage.vein, foliage.shadow)}
          </Svg>
        )}
      </View>

      <View style={[st.sheet, wideFrame && st.sheetFramed, isShortLandscape && st.sheetCompactLandscape]}>
        {/* Seamless Organic Forest Header — Zero Boxed White Frame, 88px Die-Cut Enemy Standee (`t4_out_04.jpg`) */}
        <View style={[st.headerShell, isShortLandscape && st.headerShellCompact]}>
          <View style={st.forestHeaderRow}>
            <View style={st.forestStandeeHost}>
              <View pointerEvents="none" style={st.forestStandeeShadow} />
              <EnemyAvatar
                testID="preview-enemy-avatar"
                enemy={foe}
                size={isShortLandscape ? 54 : encounter.kind === 'boss' ? 92 : 88}
                mood={foeMood}
                lightweight
                showStandeeBase={false}
                interactive
              />
            </View>
            <View style={st.forestHeaderCopy}>
              <View style={st.forestEyebrowPill}>
                <Text style={st.forestEyebrow} numberOfLines={1}>
                  {eyebrow}
                </Text>
              </View>
              <View style={st.forestTitlePlate}>
                <Text
                  style={[st.forestTitle, { fontSize: scaleText(isShortLandscape ? 16 : 19, textScale) }]}
                  numberOfLines={1}
                >
                  {formatVsFoe(foe.name)}
                </Text>
              </View>
              <View style={st.forestMetaRow}>
                <PaperRibbon
                  testID="spire-preview-hp"
                  tone="crimson"
                  notches="right"
                  size="xs"
                >
                  <View style={st.hpRibbonRow}>
                    <CraftIcon name="swords" size={12} />
                    <Text style={st.hpRibbonText} numberOfLines={1}>
                      {`${displayFoeHp.toLocaleString()} HP`}
                    </Text>
                  </View>
                </PaperRibbon>
                <View style={st.difficultyPaperPill}>
                  <Skulls n={encounter.difficulty} />
                </View>
              </View>
              {!isShortLandscape && foeTaunt ? (
                <View style={st.forestTauntPill}>
                  <Text
                    style={[st.forestTaunt, { fontSize: scaleText(11.5, textScale) }]}
                    numberOfLines={1}
                  >
                    “{foeTaunt}”
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>

        {/* Rich Warm Kraft Scrapbook Folder Backing with Subtle Folded Spine Depth (`t4_out_04.jpg`) */}
        <View style={st.folderBacking}>
          <PaperTextureLayer tone="kraft" opacity={0.76} />
          <View pointerEvents="none" style={st.folderTopCatchlight} />
          <View pointerEvents="none" style={st.folderLeftSpineCrease} />
          <View pointerEvents="none" style={st.folderRightSpineCrease} />
          <View pointerEvents="none" style={st.folderBottomBevel} />

          {/* Subtle peeking cream/kraft sheets tucked neatly inside folder margins */}
          <View pointerEvents="none" style={st.peekingPageLeft} />
          <View pointerEvents="none" style={st.peekingPageRight} />

          {/* Seamless Manila Folder Tabs + Delicate Diagonal Pastel Washi Tape on Active `My Gear` Tab */}
          <View style={[st.tabsRowHost, tab === 'gear' && st.tabsRowHostGear]}>
            <ManilaTabs
              testID="preview-tabs"
              tabs={folderTabs}
              activeKey={tab}
              onSelect={handleSelectFolderTab}
              variant="cream"
              compact={isShortLandscape}
              style={st.manilaTabsBar}
            />
            {tab === 'gear' && !isShortLandscape && (
              <View pointerEvents="none" style={st.gearTabTapeWrap}>
                <WashiTape variant="stripe" width={46} height={11} angle={-18} opacity={0.86} />
              </View>
            )}
          </View>

          {/* Stepped Folder Sheet: Aged Cream (#F6EDDC) on Briefing, Warm Kraft Tray (#EADAC0) on My Gear */}
          <View
            style={[
              st.folderSheetOuter,
              tab === 'gear' ? st.folderSheetKraftTray : st.folderSheetCream,
            ]}
          >
            <PaperTextureLayer
              tone={tab === 'gear' ? 'kraft' : 'cream'}
              opacity={tab === 'gear' ? 0.34 : 0.52}
            />
            <View
              pointerEvents="none"
              style={[
                st.folderSheetStitch,
                tab === 'gear' && st.folderSheetStitchKraft,
              ]}
            />

            <ScrollView
              ref={scrollRef}
              style={st.bodyScroll}
              contentContainerStyle={[
                st.folderBodyPad,
                tab === 'gear' && st.folderBodyPadGear,
                isShortLandscape && BATTLE_BRIEFING_STYLES.bodyCompactLandscape,
              ]}
            >
              {tab === 'briefing' ? (
                <>
                  {isShortLandscape && foeTaunt ? (
                    <View style={[BATTLE_BRIEFING_STYLES.bubble, BATTLE_BRIEFING_STYLES.bubbleInline]}>
                      <Text
                        style={[
                          BATTLE_BRIEFING_STYLES.bubbleText,
                          { fontSize: scaleText(12.5, textScale) },
                        ]}
                      >
                        “{foeTaunt}”
                      </Text>
                    </View>
                  ) : null}

                  <SummitMetaRibbon
                    timerText={formatRemainingTime(loadout.timer ?? encounter.timer)}
                    heartsText={`${run.hearts}/${run.maxHearts} carry over`}
                  />

                  <FoeAbilityCard foe={foe} />

                  {/* Sculpted Layered Golden-Cream Cardstock Signature Parry Card (`t4_out_03.jpg`) */}
                  <SpotlightTarget id="spire:preview-parry" scrollRef={scrollRef}>
                    <SummitParryCard
                      spec={encounter.parry}
                      isNew={isFirstSpecificCounter}
                      testID="spire-preview-parry"
                    />
                  </SpotlightTarget>

                  {encounter.hazards && (
                    <HazardNotices hazards={encounter.hazards} testID="spire-preview-hazards" />
                  )}
                  {encounter.shadingSurge && <ShadingSurgeNotice />}

                  {/* Victory Spoils — Warm Cream Ribbon + Cardstock Spoil Pills */}
                  <View style={st.spoilsSection}>
                    <PaperRibbon
                      label="VICTORY SPOILS"
                      tone="cream"
                      notches="right"
                      stitched
                      size="xs"
                      style={st.spoilsRibbon}
                      textStyle={st.spoilsRibbonText}
                    />
                    <View style={st.lootStrip}>
                      <View style={st.lootPill}>
                        <CraftIcon name="coin" size={15} />
                        <Text style={st.lootCoinText}>{encounter.coinReward}¢</Text>
                      </View>
                      {isFinalCampaignBoss ? (
                        <View style={st.lootPill}>
                          <Text style={st.lootText}>Summit Victory</Text>
                        </View>
                      ) : (
                        <>
                          <View style={st.lootPill}>
                            <Text style={st.lootText}>Weapon Draft</Text>
                          </View>
                          {offersPassiveDraft && (
                            <View style={st.lootPill}>
                              <Text style={st.lootText}>Skill Draft</Text>
                            </View>
                          )}
                        </>
                      )}
                      {encounter.kind === 'elite' && (
                        <View style={[st.lootPill, st.lootPillEvo]} testID="spire-preview-elite-evo">
                          <Icon name="lorc/crystal-shine" size={12} color="#6D28D9" noShadow />
                          <Text style={st.evoLootText}>Evolution (1 of 3)</Text>
                        </View>
                      )}
                      {shouldOfferScalingPassiveDraft(run, encounter) && (
                        <View style={[st.lootPill, st.lootPillEvo]} testID="spire-preview-scaling-passive">
                          <Icon name="lorc/crown" size={12} color="#6D28D9" noShadow />
                          <Text style={st.evoLootText}>Scaling Passive (1 of 3)</Text>
                        </View>
                      )}
                    </View>
                  </View>

                  {/* Bonus Challenges with Dusty Denim-Blue Cloth Swallowtail Ribbons (`t4_out_03.jpg`) */}
                  {challenges.length > 0 && (
                    <View style={st.challengesBox} testID="spire-preview-challenges">
                      <BattleGoalsHeader title="BONUS CHALLENGES" />
                      {challenges.map(ch => (
                        <BattleGoalCard
                          key={ch.id}
                          leading={<CraftIcon name="trophy" size={18} />}
                          text={ch.text}
                          subtext={ch.inspiredBy}
                          trailing={<DenimChallengeRibbon label={ch.rewardLabel} />}
                        />
                      ))}
                    </View>
                  )}

                  <BattleLoadoutSummaryCard
                    fighter={run.fighter}
                    scalingPassive={run.scalingPassive}
                    subtitle={hasUnderstudy ? 'Tap to inspect or reorder' : 'Tap to inspect gear'}
                    onOpenLoadout={() => setTab('gear')}
                    slots={summarySlots}
                    synergies={beltSynergies}
                    synergiesTestID="spire-preview-synergy"
                    showEvolutionStatus
                    armedEvoCount={armedEvoCount}
                  />
                </>
              ) : (
                <View style={st.gearStack}>
                  <SummitGearBelt
                    run={run}
                    onReorder={onReorderWeapon}
                    onSelectEvolution={onSelectEvolution}
                  />

                  <PaperSurface
                    tone="creamDeep"
                    stitched
                    tornBottom
                    stitchInset={3.5}
                    radius={12}
                    elevation="sm"
                    borderColor="#CEBC9E"
                    contentStyle={st.passivesSectionInner}
                  >
                    <Text style={BATTLE_BRIEFING_STYLES.section}>
                      {run.fighter.toUpperCase()} PASSIVES
                    </Text>
                    <FighterPassivesList
                      fighter={run.fighter}
                      scalingPassive={run.scalingPassive}
                      frameless
                    />
                  </PaperSurface>

                  {run.skillNodes.length > 0 && (
                    <View style={st.skillGroup}>
                      <PaperRibbon
                        label={`MASTERED PASSIVES (${run.skillNodes.length})`}
                        tone="lavender"
                        notches="right"
                        size="xs"
                      />
                      {run.skillNodes.map(id => (
                        <SkillNodeRow key={id} nodeId={id} />
                      ))}
                    </View>
                  )}

                  <StitchedButton
                    testID="spire-preview-inspect-build"
                    size="sm"
                    variant="cream"
                    fullWidth
                    accessibilityLabel="Full Build & Evolutions"
                    onPress={() => {
                      sfx('click');
                      onInspectBuild();
                    }}
                  >
                    <View style={st.ctaIconRow}>
                      <CraftIcon name="gear" size={16} />
                      <Text style={st.inspectBtnText} numberOfLines={1}>Full Build &amp; Evolutions</Text>
                    </View>
                  </StitchedButton>
                </View>
              )}
            </ScrollView>
          </View>
        </View>

        <BattleBriefingFooter
          compactLandscape={isShortLandscape}
          style={st.footerPaper}
          statusBanner={
            coopReady && (coopReady.localReady || coopReady.allyReady) ? (
              <View style={st.coopReadyStrip} testID="spire-preview-coop-status">
                <Icon
                  name={
                    coopReady.localReady && !coopReady.allyReady
                      ? 'lorc/hourglass'
                      : 'lorc/checked-shield'
                  }
                  size={14}
                  color={PAPER.teal}
                  noShadow
                />
                <Text style={st.coopReadyText}>
                  {coopReady.localReady && !coopReady.allyReady
                    ? (coopReady.totalPlayers ?? 2) > 2
                      ? `Waiting for ${coopReady.allyName} (${coopReady.readyCount ?? 1}/${coopReady.totalPlayers} ready)…`
                      : `Waiting for ${coopReady.allyName}…`
                    : (coopReady.totalPlayers ?? 2) > 2
                      ? 'All allies ready ✓'
                      : `${coopReady.allyName} is ready ✓`}
                </Text>
              </View>
            ) : undefined
          }
        >
          {/* Lock exiting Before Battle in Co-Op once the party has agreed to enter */}
          {onBack && !coopReady && (
            <View style={st.backBevelWrap}>
              <StitchedButton
                testID="spire-preview-back"
                size={isShortLandscape ? 'sm' : 'md'}
                variant="cream"
                label="Back"
                textStyle={st.backCtaText}
                fullWidth
                onPress={() => {
                  sfx('click');
                  onBack();
                }}
              />
            </View>
          )}
          <SpotlightTarget id="spire:preview-fight" style={onBack && !coopReady ? st.fightBtnFlex : st.flexOne}>
            <View style={st.fightBtnHost}>
              <View style={st.fightBevelWrap}>
                <StitchedButton
                  testID="spire-enter-fight"
                  size={isShortLandscape ? 'sm' : 'md'}
                  variant="gold"
                  staples
                  fullWidth
                  accessibilityLabel={fightBtnLabel}
                  disabled={fightDisabled}
                  onPress={() => {
                    sfx('confirm');
                    onFight();
                  }}
                >
                  <View style={st.ctaIconRow}>
                    {isWaitingAlly ? (
                      <Icon name="lorc/hourglass" size={16} color={PAPER.ink} noShadow />
                    ) : (
                      <CraftIcon name="swords" size={19} />
                    )}
                    <Text style={st.fightCtaText} numberOfLines={1}>{fightBtnLabel}</Text>
                  </View>
                </StitchedButton>
              </View>
              {!fightDisabled && HAS_SVG_SPARK && (
                <View pointerEvents="none" style={st.fightSparkBadge}>
                  <Svg width={22} height={22} viewBox="0 0 24 24">
                    <Polygon
                      points="10,1 12.2,7.6 18.8,9.8 12.2,12 10,18.6 7.8,12 1.2,9.8 7.8,7.6"
                      fill={PAPER.goldLight}
                      stroke={PAPER.ink}
                      strokeWidth={1.3}
                      strokeLinejoin="round"
                    />
                    <Polygon
                      points="19.2,13 20.3,16.2 23.4,17.3 20.3,18.4 19.2,21.6 18.1,18.4 15,17.3 18.1,16.2"
                      fill={PAPER.gold}
                      stroke={PAPER.ink}
                      strokeWidth={1.1}
                      strokeLinejoin="round"
                    />
                  </Svg>
                </View>
              )}
            </View>
          </SpotlightTarget>
        </BattleBriefingFooter>
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', position: 'relative', overflow: 'hidden' },
  biomeBackdropWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 190,
    overflow: 'hidden',
  },
  biomeBackdropImg: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  biomeBackdropVeil: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.24,
  },
  sheet: {
    flex: 1,
    width: '100%',
    maxWidth: 520,
    overflow: 'hidden',
    zIndex: 2,
  },
  sheetFramed: {
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderColor: PAPER.kraftRim,
  },
  sheetCompactLandscape: { maxWidth: 640 },
  headerShell: {
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 5,
  },
  headerShellCompact: {
    paddingVertical: 3,
  },
  forestHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  forestStandeeHost: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  forestStandeeShadow: {
    position: 'absolute',
    bottom: 2,
    width: 68,
    height: 11,
    borderRadius: 999,
    backgroundColor: 'rgba(26, 38, 22, 0.28)',
  },
  forestHeaderCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3.5,
  },
  forestEyebrowPill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    backgroundColor: 'rgba(246, 237, 220, 0.88)',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  forestEyebrow: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: '#3A2B20',
  },
  forestTitlePlate: {
    alignSelf: 'flex-start',
    backgroundColor: PAPER.cream,
    borderRadius: 3,
    borderWidth: 1,
    borderBottomWidth: 2,
    borderColor: '#D6C4A4',
    borderBottomColor: '#BDA782',
    paddingHorizontal: 8,
    paddingVertical: 2,
    ...PAPER_SHADOW.sm,
  },
  forestTitle: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: -0.2,
  },
  forestMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  hpRibbonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  hpRibbonText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  difficultyPaperPill: {
    backgroundColor: 'rgba(246, 237, 220, 0.92)',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#CEBA99',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  forestTauntPill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    backgroundColor: 'rgba(246, 237, 220, 0.88)',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  forestTaunt: {
    fontFamily: BODY_FONT,
    fontStyle: 'italic',
    fontWeight: '700',
    color: '#3A2B20',
  },
  folderBacking: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    backgroundColor: '#C19F72',
    borderTopLeftRadius: 15,
    borderTopRightRadius: 15,
    borderTopWidth: 1.5,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderColor: '#98754A',
    paddingTop: 10,
    paddingHorizontal: 10,
    paddingBottom: 6,
    overflow: 'hidden',
    ...PAPER_SHADOW.md,
  },
  folderTopCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: 'rgba(255, 249, 234, 0.56)',
    zIndex: 2,
  },
  folderLeftSpineCrease: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 4,
    backgroundColor: 'rgba(104, 74, 38, 0.22)',
    borderRightWidth: 1,
    borderRightColor: 'rgba(255, 246, 226, 0.26)',
    zIndex: 2,
  },
  folderRightSpineCrease: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: 4,
    backgroundColor: 'rgba(104, 74, 38, 0.22)',
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255, 246, 226, 0.22)',
    zIndex: 2,
  },
  folderBottomBevel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3.5,
    backgroundColor: '#8F6F45',
    zIndex: 2,
  },
  peekingPageLeft: {
    position: 'absolute',
    top: 44,
    bottom: 8,
    left: 5,
    width: 4,
    backgroundColor: PAPER.creamDeep,
    borderLeftWidth: 1,
    borderColor: '#C4AE8B',
    borderTopLeftRadius: 4,
    borderBottomLeftRadius: 4,
    zIndex: 2,
  },
  peekingPageRight: {
    position: 'absolute',
    top: 46,
    bottom: 8,
    right: 5,
    width: 4,
    backgroundColor: PAPER.creamDeep,
    borderRightWidth: 1,
    borderColor: '#C4AE8B',
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
    zIndex: 2,
  },
  tabsRowHost: {
    position: 'relative',
    zIndex: 6,
    marginBottom: -1.5,
    overflow: 'visible',
  },
  tabsRowHostGear: {
    marginBottom: -1.5,
    overflow: 'visible',
  },
  gearTabTapeWrap: {
    position: 'absolute',
    top: -4,
    right: 22,
    zIndex: 12,
  },
  manilaTabsBar: {
    paddingHorizontal: 2,
  },
  folderSheetOuter: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    borderRadius: 11,
    borderWidth: 1.25,
    borderColor: '#C9B494',
    overflow: 'hidden',
    zIndex: 3,
  },
  folderSheetCream: {
    backgroundColor: PAPER.cream,
  },
  folderSheetKraftTray: {
    backgroundColor: PAPER.kraftTray,
    borderColor: '#BFA47E',
  },
  folderSheetStitch: {
    position: 'absolute',
    top: 3.5,
    right: 3.5,
    bottom: 3.5,
    left: 3.5,
    borderRadius: 7.5,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#BEA889',
    zIndex: 6,
  },
  folderSheetStitchKraft: {
    borderColor: 'rgba(148, 118, 78, 0.45)',
  },
  bodyScroll: {
    flex: 1,
    minHeight: 0,
    zIndex: 2,
  },
  folderBodyPad: {
    paddingHorizontal: 10,
    paddingTop: 7,
    paddingBottom: 9,
    gap: 5.5,
  },
  folderBodyPadGear: {
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 8,
    gap: 7,
  },
  metaStripWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 4,
    paddingVertical: 3,
  },
  metaLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
    minWidth: 0,
  },
  metaItemText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  metaDot: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#B59F7E',
  },
  traitsRibbonHost: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    ...PAPER_SHADOW.sm,
  },
  traitsRibbonNotch: {
    width: 9,
    height: 24,
    marginRight: -1,
  },
  traitsRibbonBody: {
    position: 'relative',
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.cream,
    borderTopWidth: 1.1,
    borderBottomWidth: 1.3,
    borderRightWidth: 1.1,
    borderColor: '#C9B38F',
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
    paddingHorizontal: 7,
  },
  traitsRibbonStitch: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(165, 138, 99, 0.48)',
  },
  traitsIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  traitsRibbonText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  parryCardHost: {
    position: 'relative',
    paddingHorizontal: 4,
    overflow: 'visible',
  },
  parrySparkLeft: {
    position: 'absolute',
    left: -6,
    top: '50%',
    marginTop: -23,
    zIndex: 10,
  },
  parrySparkRight: {
    position: 'absolute',
    right: -6,
    top: '50%',
    marginTop: -23,
    zIndex: 10,
  },
  parryCardPlaque: {
    borderRadius: 12,
    backgroundColor: '#E8B23B',
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: '#C98F1E',
    borderBottomColor: '#A46E10',
    padding: 3,
    ...PAPER_SHADOW.md,
  },
  parryCardFace: {
    position: 'relative',
    backgroundColor: '#FFF9E8',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#E5BC5E',
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 46,
    justifyContent: 'center',
  },
  parryCardStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 6.5,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#C99530',
  },
  parryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  parryLeftCol: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 102,
    gap: 1.5,
  },
  parryTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
  },
  parryNewPill: {
    backgroundColor: PAPER.gold,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 4.5,
    paddingVertical: 1,
    flexShrink: 0,
  },
  parryNewPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.4,
  },
  parryTitle: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: PAPER.ink,
  },
  parryMetaSub: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
    fontVariant: ['tabular-nums'],
    paddingLeft: 20,
  },
  parryCounterPill: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FBE082',
    borderWidth: 1.4,
    borderBottomWidth: 2.5,
    borderColor: '#C98F1E',
    borderBottomColor: '#A16D10',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexShrink: 0,
    maxWidth: '100%',
  },
  parryCounterStitch: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderRadius: 4.5,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  parryCounterText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.15,
    color: PAPER.ink,
  },
  parryDetailWrap: {
    marginTop: 7,
    paddingTop: 7,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderTopColor: '#DFC58A',
  },
  parryHelperText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    lineHeight: 16.5,
    fontWeight: '600',
    color: PAPER.inkMuted,
  },
  beltSectionWrap: {
    position: 'relative',
    backgroundColor: PAPER.cream,
    borderRadius: 12,
    borderWidth: 1.25,
    borderColor: '#CDB794',
    paddingHorizontal: 9,
    paddingTop: 12,
    paddingBottom: 9,
    gap: 7,
    marginTop: 5,
    ...PAPER_SHADOW.sm,
  },
  beltSeamHeaderRow: {
    position: 'absolute',
    top: -10,
    left: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    zIndex: 6,
  },
  beltSeamTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.cream,
    borderWidth: 1,
    borderColor: '#D6C2A0',
    borderRadius: 4,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    flexShrink: 1,
    minWidth: 0,
  },
  beltSeamTitle: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.85,
    color: PAPER.ink,
  },
  beltFullPill: {
    backgroundColor: PAPER.goldLight,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    flexShrink: 0,
  },
  beltFullPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: PAPER.ink,
  },
  beltOrderHint: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
    backgroundColor: PAPER.cream,
    paddingHorizontal: 4,
  },
  beltUnderstudyBanner: {
    backgroundColor: '#FAF1D6',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.goldDark,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  beltUnderstudyText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#7C510C',
  },
  beltList: {
    gap: 5,
  },
  calmBeltRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F4E9D6',
    borderWidth: 1,
    borderColor: '#CEBA9B',
    borderRadius: 9,
    paddingHorizontal: 4,
    paddingVertical: 3,
  },
  calmBeltRowSelected: {
    backgroundColor: '#F3E7D2',
    borderColor: '#C1A986',
  },
  calmBeltRowCopied: {
    borderColor: PAPER.goldDark,
    backgroundColor: '#FAF1D6',
  },
  beltSlotNum: {
    width: 16,
    textAlign: 'center',
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.inkMuted,
    fontVariant: ['tabular-nums'],
  },
  beltChipFlex: {
    flex: 1,
    minWidth: 0,
  },
  calmBeltChip: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderBottomWidth: 0,
    paddingVertical: 4,
    paddingHorizontal: 6,
    shadowOpacity: 0,
    elevation: 0,
  },
  calmBeltChipInspected: {
    backgroundColor: 'transparent',
  },
  beltCopiedPill: {
    backgroundColor: PAPER.goldLight,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  beltCopiedPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: PAPER.ink,
  },
  beltMoveGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  beltMoveBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 1.4,
    borderBottomWidth: 2.2,
    borderColor: PAPER.kraftRim,
    borderBottomColor: PAPER.corrugated,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  beltMoveText: {
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
  },
  beltBtnDisabled: {
    opacity: 0.35,
  },
  spoilsSection: { gap: 3.5 },
  spoilsRibbon: { alignSelf: 'flex-start' },
  spoilsRibbonText: { fontSize: 10, letterSpacing: 0.85, color: PAPER.ink },
  lootStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.kraftTray,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#CEB692',
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  lootPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.cream,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#D2C0A0',
    paddingHorizontal: 7,
    paddingVertical: 3,
    ...PAPER_SHADOW.sm,
  },
  lootPillEvo: {
    backgroundColor: PAPER.lavenderBanner,
    borderColor: '#C3B0DF',
  },
  lootCoinText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  lootText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.ink,
  },
  evoLootText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#4C1D95',
  },
  challengesBox: { gap: 4.5 },
  denimRibbonHost: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    maxWidth: '52%',
    ...PAPER_SHADOW.sm,
  },
  denimRibbonNotch: {
    width: 10,
    height: 24,
    marginRight: -1,
  },
  denimRibbonBody: {
    position: 'relative',
    minHeight: 24,
    backgroundColor: '#5B7A99',
    borderTopWidth: 1.2,
    borderBottomWidth: 1.4,
    borderRightWidth: 1.2,
    borderColor: '#435E7A',
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
    paddingHorizontal: 9,
    justifyContent: 'center',
  },
  denimStitchTop: {
    position: 'absolute',
    top: 2.5,
    left: 2,
    right: 3,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#C7D8E8',
  },
  denimStitchBottom: {
    position: 'absolute',
    bottom: 2.5,
    left: 2,
    right: 3,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#C7D8E8',
  },
  challengeRewardText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  gearStack: { gap: 7 },
  passivesSectionInner: {
    padding: 9,
    gap: 5,
  },
  skillGroup: { gap: 5 },
  footerPaper: {
    backgroundColor: PAPER.creamDeep,
    borderTopColor: '#CBB692',
    paddingVertical: 8,
  },
  backBevelWrap: {
    flex: 3.2,
    borderRadius: 11,
    backgroundColor: '#B59C76',
    paddingBottom: 3,
  },
  backCtaText: {
    textTransform: 'uppercase',
    letterSpacing: 0.9,
  },
  fightBtnFlex: { flex: 6.8 },
  fightBtnHost: {
    position: 'relative',
    width: '100%',
    overflow: 'visible',
  },
  fightBevelWrap: {
    borderRadius: 11,
    backgroundColor: '#8B6224',
    paddingBottom: 3.5,
  },
  fightSparkBadge: {
    position: 'absolute',
    top: -9,
    right: 8,
    zIndex: 12,
  },
  ctaIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  fightCtaText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 15.5,
    fontWeight: '900',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    color: PAPER.ink,
  },
  inspectBtnText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: PAPER.ink,
  },
  flexOne: { flex: 1 },
  coopReadyStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#D6EFEA',
    borderWidth: 1,
    borderColor: PAPER.teal,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  coopReadyText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.tealDark,
  },
});

export default SpireEncounterPreview;
