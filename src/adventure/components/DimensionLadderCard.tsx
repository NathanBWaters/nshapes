/**
 * Pre-Fight Visual Board Traits Ladder Card (`DimensionLadderCard`).
 *
 * Shown on both **Adventure Level Preview** (`LevelPreview.tsx`) and
 * **Starfall Summit Encounter Preview** (`SpireEncounterPreview.tsx`).
 *
 * Visually demonstrates how the board's active traits evolve during a fight by
 * showing a 3-card all-different trio for each stage — locked traits stay
 * identical across all 3 cards while every active trait spans all 3 values:
 *  - Stage 1 (Start): e.g. 1 Trait · Color → [2 Orange Bolts] [2 Blue Bolts] [2 Pink Bolts]
 *  - Stage 2 (+Number): 2 Traits · +Number → [1 Orange Bolt] [2 Blue Bolts] [3 Pink Bolts]
 *  - Stage 3 (+Shape): 3 Traits · +Shape → [1 Orange Circle] [2 Blue Triangles] [3 Pink Bolts]
 *  - Optional Surge stage (rose-tinted) when Trait Surge introduces another trait
 *    temporarily (or a compact Surge callout when that trait is already a permanent step).
 *  - Optional multi-wave summary for multi-head bosses (e.g. Nebula Tri-Hydra).
 *
 * Intentionally omits internal progression triggers (timers, move counts, fast-track
 * gates) and raw damage multipliers (`×4`, `×16`) so players immediately grasp what
 * the cards evolve into without math or rule clutter.
 *
 * Guardrails:
 *  - Flat non-interactive cardstock info surface (Clarity Principle 2: zero button chrome).
 *  - Plain English, zero raw OS emojis, zero banned `dimension`/`1D-5D` wording,
 *    ONLY registered `ICON_REGISTRY` icons.
 *  - All `<Text>` >= 11px (`MIN_READABLE_FONT_PX`) with `MONO_FONT` + `tabular-nums`.
 */
import React, { memo, useId } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Circle, Defs, G, Pattern, Polygon, Rect, Svg } from 'react-native-svg';
import Icon from '@/components/Icon';
import { PaperTextureLayer } from '@/components/papercraft';
import type { AttributeName, Background, Color, Shading, Shape } from '@/types';
import { useColorblind } from '@/utils/cardColors';
import {
  CARD_SHAPE_GEOMETRY,
  CARD_STOCK_BORDER,
  COLOR_BADGE_LETTER,
  formatColorName,
  formatShapeName,
  getCardShapeColor,
  getCardStockBackground,
} from '@/utils/cardVisuals';
import { PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import {
  defaultLockedValue,
  SURGE_TRAIT_PRIORITY,
  TRAIT_DISPLAY_NAME,
  traitCountLabel,
} from '../engine/dimensions';
import type { DimensionProfile, DimensionStep, TraitLocks } from '../types';
import { INK, TONE } from './ui';

export interface WaveDimensionSummary {
  foeName: string;
  profile: DimensionProfile;
}

export interface DimensionLadderCardProps {
  profile?: DimensionProfile | null;
  /** Optional multi-wave profiles (e.g. Hydra Heads I / II / III) */
  waveProfiles?: readonly WaveDimensionSummary[];
  /** Legacy/fallback shading surge flag when `profile.surge` is omitted */
  hasShadingSurge?: boolean;
  /** Suppress the Trait Surge badge when a LessonCard is already debuting Shading */
  suppressSurgeBadge?: boolean;
  /** Optional explicit colorblind override (defaults to `useColorblind()`) */
  colorblind?: boolean;
  testID?: string;
  surgeTestID?: string;
}

export interface TraitSampleCard {
  shape: Shape;
  color: Color;
  number: 1 | 2 | 3;
  shading: Shading;
  background: Background;
}

export interface TraitEvolutionStage {
  key: string;
  kind: 'start' | 'step' | 'surge';
  activeTraits: readonly AttributeName[];
  addedTrait: AttributeName | null;
  cards: readonly [TraitSampleCard, TraitSampleCard, TraitSampleCard];
}

// Canonical ordered 3-value palettes so every locked value stays naturally
// anchored in its column while the other two columns branch out on evolution.
const STAGE_COLOR_ORDER: readonly [Color, Color, Color] = ['red', 'green', 'purple'];
const STAGE_SHAPE_ORDER: readonly [Shape, Shape, Shape] = ['oval', 'diamond', 'squiggle'];
const STAGE_NUMBER_ORDER: readonly [1, 2, 3] = [1, 2, 3];
const STAGE_SHADING_ORDER: readonly [Shading, Shading, Shading] = ['solid', 'striped', 'open'];
const STAGE_BG_ORDER: readonly [Background, Background, Background] = ['white', 'beige', 'charcoal'];

const formatShadingWord = (shading: Shading): string => {
  switch (shading) {
    case 'striped':
      return 'Striped';
    case 'open':
      return 'Open';
    case 'solid':
    default:
      return 'Solid';
  }
};

/**
 * Formats the starting board's locked visual look in natural plain English
 * (e.g. `"All Blue Bolts"`, `"All 1 Orange Circle"`, `"All Striped Triangles"`, `"All Circles"`).
 * Used for accessibility labels and exported for diagnostics/tests.
 */
export const formatLockedLookSummary = (
  start: readonly AttributeName[],
  locks: TraitLocks | undefined,
  steps: readonly DimensionStep[],
  hasSurge: boolean,
  surgeTrait: AttributeName | undefined,
  colorblind = false
): string | null => {
  const active = new Set<AttributeName>(start);
  const mentionedLater = new Set<AttributeName>(steps.map(s => s.addTrait));
  if (surgeTrait) mentionedLater.add(surgeTrait);
  else if (hasSurge && !active.has('shading')) mentionedLater.add('shading');

  const colorLocked = !active.has('color') && (locks?.color !== undefined || mentionedLater.has('color'));
  const shapeLocked = !active.has('shape') && (locks?.shape !== undefined || mentionedLater.has('shape'));
  const rawNumber = defaultLockedValue('number', locks) as 1 | 2 | 3;
  const numberLocked =
    !active.has('number') &&
    (locks?.number !== undefined || (mentionedLater.has('number') && !shapeLocked && !colorLocked));
  const rawShading = defaultLockedValue('shading', locks) as Shading;
  const shadingLocked =
    !active.has('shading') &&
    (rawShading !== 'solid' ||
      (locks?.shading !== undefined && mentionedLater.has('shading')) ||
      (mentionedLater.has('shading') && !colorLocked && !shapeLocked && !numberLocked));

  if (!colorLocked && !shapeLocked && !numberLocked && !shadingLocked) {
    return null;
  }

  const parts: string[] = [];

  if (numberLocked && (shapeLocked || colorLocked || shadingLocked)) {
    parts.push(String(rawNumber));
  }
  if (shadingLocked) {
    parts.push(formatShadingWord(rawShading));
  }
  if (colorLocked) {
    const c = defaultLockedValue('color', locks) as Color;
    const label = formatColorName(c);
    parts.push(colorblind ? `${label} (${COLOR_BADGE_LETTER[c]})` : label);
  }
  if (shapeLocked) {
    const sh = defaultLockedValue('shape', locks) as Shape;
    const singular = numberLocked && rawNumber === 1;
    parts.push(formatShapeName(sh, !singular));
  } else if (numberLocked && parts.length === 0) {
    parts.push(`${rawNumber}s`);
  }

  if (parts.length === 0) return null;
  return `All ${parts.join(' ')}`;
};

/**
 * Builds the 3 representative sample cards for a board stage:
 * every active trait spans all 3 distinct values (forming a valid all-different
 * match), while every inactive trait stays locked to the stage's fixed value.
 */
export const buildStageSampleCards = (
  activeTraits: readonly AttributeName[],
  locks?: TraitLocks | null
): readonly [TraitSampleCard, TraitSampleCard, TraitSampleCard] => {
  const active = new Set<AttributeName>(activeTraits);
  const lockedColor = defaultLockedValue('color', locks) as Color;
  const lockedShape = defaultLockedValue('shape', locks) as Shape;
  const lockedNumber = defaultLockedValue('number', locks) as 1 | 2 | 3;
  const lockedShading = defaultLockedValue('shading', locks) as Shading;
  const lockedBg = defaultLockedValue('background', locks) as Background;

  const makeCard = (idx: 0 | 1 | 2): TraitSampleCard => ({
    color: active.has('color') ? STAGE_COLOR_ORDER[idx] : lockedColor,
    shape: active.has('shape') ? STAGE_SHAPE_ORDER[idx] : lockedShape,
    number: active.has('number') ? STAGE_NUMBER_ORDER[idx] : lockedNumber,
    shading: active.has('shading') ? STAGE_SHADING_ORDER[idx] : lockedShading,
    background: active.has('background') ? STAGE_BG_ORDER[idx] : lockedBg,
  });

  return [makeCard(0), makeCard(1), makeCard(2)];
};

const resolveSurgeTrait = (profile: DimensionProfile | null | undefined): AttributeName => {
  if (profile?.surge?.trait) return profile.surge.trait;
  const finalTraits = new Set<AttributeName>([
    ...(profile?.start ?? []),
    ...(profile?.steps.map(s => s.addTrait) ?? []),
  ]);
  return SURGE_TRAIT_PRIORITY.find(t => !finalTraits.has(t)) ?? 'shading';
};

/** Builds the ordered visual stages (start, permanent steps, and optional surge stage). */
export const buildEvolutionStages = (
  startTraits: readonly AttributeName[],
  steps: readonly DimensionStep[],
  locks: TraitLocks | undefined,
  includeSurgeStage: boolean,
  surgeTrait: AttributeName
): {
  stages: TraitEvolutionStage[];
  surgeAddsNewTrait: boolean;
} => {
  const stages: TraitEvolutionStage[] = [];
  const running: AttributeName[] = [];

  for (const trait of startTraits) {
    if (!running.includes(trait)) running.push(trait);
  }
  const initialActive = [...running];
  stages.push({
    key: 'start',
    kind: 'start',
    activeTraits: initialActive,
    addedTrait: null,
    cards: buildStageSampleCards(initialActive, locks),
  });

  steps.forEach((step, idx) => {
    if (!running.includes(step.addTrait)) running.push(step.addTrait);
    const snapshot = [...running];
    stages.push({
      key: `step-${idx + 1}-${step.addTrait}`,
      kind: 'step',
      activeTraits: snapshot,
      addedTrait: step.addTrait,
      cards: buildStageSampleCards(snapshot, locks),
    });
  });

  const surgeAddsNewTrait = !running.includes(surgeTrait);
  if (includeSurgeStage && surgeAddsNewTrait) {
    const surgeActive = [...running, surgeTrait];
    stages.push({
      key: `surge-${surgeTrait}`,
      kind: 'surge',
      activeTraits: surgeActive,
      addedTrait: surgeTrait,
      cards: buildStageSampleCards(surgeActive, locks),
    });
  }

  return { stages, surgeAddsNewTrait };
};

// ─── Crisp Miniature Papercraft Card Renderer ────────────────────────────────

const MINI_CELL_W = 24.9;
const MINI_CELL_H = 31.3;
const MINI_SINGLE_VIEWBOX = `0.1 0.1 ${MINI_CELL_W} ${MINI_CELL_H}`;
const MINI_MULTI_VIEWBOX_W = 78;
const MINI_MULTI_VIEWBOX = `0.1 0.1 ${MINI_MULTI_VIEWBOX_W} ${MINI_CELL_H}`;
const MINI_SLOT_X: Record<1 | 2 | 3, readonly number[]> = {
  1: [26.55],
  2: [12.4, 40.7],
  3: [1.1, 26.55, 52.0],
};
// Wider hatch pitch + bold outline stroke so Solid / Striped / Open read cleanly at thumbnail size
const MINI_STRIPE_PITCH = 5.2;
const MINI_OUTLINE_STROKE = 2.5;
const MINI_SOLID_STROKE = 0.9;

const MiniTraitCard: React.FC<{
  card: TraitSampleCard;
  singleCell: boolean;
  colorblind: boolean;
  patternUid: string;
  testID?: string;
}> = memo(function MiniTraitCard({ card, singleCell, colorblind, patternUid, testID }) {
  const strokeColor = getCardShapeColor(card.color, card.background);
  const bgColor = getCardStockBackground(card.background);
  const isCharcoal = card.background === 'charcoal';
  const isMist = card.background === 'beige';
  const borderColor = isCharcoal
    ? '#57534E'
    : isMist
      ? (CARD_STOCK_BORDER.beige ?? '#6489B8')
      : '#CFC1A7';
  const borderBottomColor = isCharcoal ? '#292524' : isMist ? '#486894' : '#B39F7D';

  const isSolid = card.shading === 'solid';
  const isStriped = card.shading === 'striped';
  const patternId = `mini-stripe-${patternUid}`;
  const fill = isSolid ? strokeColor : isStriped ? `url(#${patternId})` : 'transparent';
  const shadowFill = isCharcoal ? 'rgba(0, 0, 0, 0.42)' : 'rgba(54, 36, 18, 0.18)';

  const slots = singleCell ? [0] : MINI_SLOT_X[card.number];
  const { cx, cy, r } = CARD_SHAPE_GEOMETRY.circle;
  const solidR = r + 0.7;

  return (
    <View style={st.miniCardCol} testID={testID}>
      <View
        style={[
          st.miniCardFace,
          {
            backgroundColor: bgColor,
            borderColor,
            borderBottomColor,
          },
        ]}
      >
        <Svg
          width="100%"
          height={singleCell ? '92%' : '86%'}
          viewBox={singleCell ? MINI_SINGLE_VIEWBOX : MINI_MULTI_VIEWBOX}
          preserveAspectRatio="xMidYMid meet"
        >
          {isStriped && (
            <Defs>
              <Pattern
                id={patternId}
                patternUnits="userSpaceOnUse"
                width={MINI_STRIPE_PITCH}
                height={MINI_STRIPE_PITCH}
                patternTransform="rotate(45)"
              >
                <Rect
                  x="0"
                  y="0"
                  width={MINI_STRIPE_PITCH}
                  height={MINI_STRIPE_PITCH * 0.46}
                  fill={strokeColor}
                />
              </Pattern>
            </Defs>
          )}

          {card.shape === 'oval'
            ? slots.map((dx, i) => (
                <G key={i} transform={dx ? `translate(${dx}, 0)` : undefined}>
                  {isSolid && (
                    <Circle cx={cx + 0.7} cy={cy + 1.15} r={solidR} fill={shadowFill} />
                  )}
                  <Circle
                    cx={cx}
                    cy={cy}
                    r={isSolid ? solidR : r}
                    fill={fill}
                    stroke={isSolid ? 'none' : strokeColor}
                    strokeWidth={isSolid ? 0 : MINI_OUTLINE_STROKE}
                  />
                </G>
              ))
            : card.shape === 'diamond'
              ? slots.map((dx, i) => (
                  <G key={i} transform={dx ? `translate(${dx}, 0)` : undefined}>
                    {isSolid && (
                      <Polygon
                        points={CARD_SHAPE_GEOMETRY.trianglePoints}
                        transform="translate(0.7, 1.15)"
                        fill={shadowFill}
                        stroke={shadowFill}
                        strokeWidth={MINI_SOLID_STROKE}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    )}
                    <Polygon
                      points={CARD_SHAPE_GEOMETRY.trianglePoints}
                      fill={fill}
                      stroke={strokeColor}
                      strokeWidth={isSolid ? MINI_SOLID_STROKE : MINI_OUTLINE_STROKE}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  </G>
                ))
              : slots.map((dx, i) => (
                  <G key={i} transform={dx ? `translate(${dx}, 0)` : undefined}>
                    {isSolid && (
                      <Polygon
                        points={CARD_SHAPE_GEOMETRY.boltPoints}
                        transform="translate(0.7, 1.15)"
                        fill={shadowFill}
                        stroke={shadowFill}
                        strokeWidth={MINI_SOLID_STROKE}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    )}
                    <Polygon
                      points={CARD_SHAPE_GEOMETRY.boltPoints}
                      fill={fill}
                      stroke={strokeColor}
                      strokeWidth={isSolid ? MINI_SOLID_STROKE : MINI_OUTLINE_STROKE}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  </G>
                ))}
        </Svg>
      </View>

      {colorblind && (
        <Text
          style={[st.cbLetter, { color: strokeColor }]}
          numberOfLines={1}
          importantForAccessibility="no"
        >
          {COLOR_BADGE_LETTER[card.color]}
        </Text>
      )}
    </View>
  );
});

export const DimensionLadderCard: React.FC<DimensionLadderCardProps> = ({
  profile,
  waveProfiles,
  hasShadingSurge = false,
  suppressSurgeBadge = false,
  colorblind: colorblindProp,
  testID = 'dimension-ladder-card',
  surgeTestID = 'preview-shading-surge',
}) => {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');
  const contextColorblind = useColorblind();
  const colorblind = colorblindProp ?? contextColorblind;
  const textScale = useTextScale();

  const primary = profile ?? waveProfiles?.[0]?.profile ?? null;
  const hasSurge = Boolean(primary?.surge || hasShadingSurge);

  if (!primary && !hasSurge) return null;

  const startTraits: readonly AttributeName[] = primary?.start?.length
    ? primary.start
    : ['shape', 'color', 'number'];
  const steps = primary?.steps ?? [];
  const surgeTrait = resolveSurgeTrait(primary);
  const showSurge = hasSurge && !suppressSurgeBadge;

  const { stages, surgeAddsNewTrait } = buildEvolutionStages(
    startTraits,
    steps,
    primary?.locks,
    showSurge,
    surgeTrait
  );

  const startDim = stages[0].activeTraits.length;
  const peakDim = stages[stages.length - 1].activeTraits.length;
  const rangeText =
    peakDim > startDim ? `${startDim} → ${peakDim} Traits` : traitCountLabel(startDim);

  // Use a big centered single shape ONLY when count stays locked at 1 for the entire ladder
  const numberEverActive = stages.some(s => s.activeTraits.includes('number'));
  const lockedNumber = defaultLockedValue('number', primary?.locks) as 1 | 2 | 3;
  const useSingleCell = !numberEverActive && lockedNumber === 1;

  const startTraitNames = startTraits.map(t => TRAIT_DISPLAY_NAME[t]).join(', ');
  const lockedLook = formatLockedLookSummary(
    startTraits,
    primary?.locks,
    steps,
    hasSurge,
    primary?.surge?.trait,
    colorblind
  );

  const extraWaves = (waveProfiles ?? []).slice(1);
  const labelColWidth = Math.round(92 * Math.min(textScale, 1.18));

  const a11ySteps = stages
    .slice(1)
    .map(stage => {
      const added = stage.addedTrait ? TRAIT_DISPLAY_NAME[stage.addedTrait] : '';
      return stage.kind === 'surge'
        ? `Trait Surge adds ${added}`
        : `${traitCountLabel(stage.activeTraits.length)} adds ${added}`;
    })
    .join(', then ');

  const accessibilitySummary = [
    `Board traits start with ${traitCountLabel(startDim)}: ${startTraitNames}${lockedLook ? ` (${lockedLook})` : ''}`,
    a11ySteps ? `Evolves: ${a11ySteps}` : '',
    showSurge && !surgeAddsNewTrait ? `Trait Surge bursts ${TRAIT_DISPLAY_NAME[surgeTrait]} early` : '',
  ]
    .filter(Boolean)
    .join('. ');

  return (
    <View testID={testID} style={st.card} accessibilityLabel={accessibilitySummary}>
      <PaperTextureLayer tone="cream" opacity={0.38} borderRadius={10} />

      {/* Header row */}
      <View style={st.headerRow}>
        <View style={st.headerLeft}>
          <Icon name="lorc/cubes" size={14} color={INK} noShadow />
          <Text style={[st.headerTitle, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>
            BOARD TRAITS
          </Text>
        </View>
        <View style={st.rangePill} testID="dimension-ladder-range">
          <Text style={[st.rangePillText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
            {rangeText}
          </Text>
        </View>
      </View>

      {/* Visual Evolution Stages — column-aligned 3-card trios */}
      <View style={st.stagesList} testID="dimension-ladder-steps">
        {stages.map((stage, stageIdx) => {
          const isStart = stage.kind === 'start';
          const isSurgeRow = stage.kind === 'surge';
          const rowTestID = isStart
            ? 'dimension-ladder-start'
            : isSurgeRow
              ? surgeTestID
              : `dimension-step-${stageIdx}`;
          const countLabel = isSurgeRow ? 'Surge' : traitCountLabel(stage.activeTraits.length);
          const traitLabel = isStart
            ? startTraitNames
            : `+ ${stage.addedTrait ? TRAIT_DISPLAY_NAME[stage.addedTrait] : ''}`;

          return (
            <React.Fragment key={stage.key}>
              {stageIdx > 0 && (
                <View style={st.connectorRow} importantForAccessibility="no">
                  <View style={{ width: labelColWidth }} />
                  <View style={st.connectorTrack}>
                    <View style={st.connectorCardsSpan}>
                      <Text style={[st.connectorArrow, isSurgeRow && st.connectorArrowSurge]}>
                        ↓
                      </Text>
                    </View>
                  </View>
                </View>
              )}

              <View
                testID={rowTestID}
                style={[
                  st.stageRow,
                  isStart && st.stageRowStart,
                  isSurgeRow && st.stageRowSurge,
                ]}
              >
                <View style={[st.stageMeta, { width: labelColWidth }]}>
                  <View style={st.stageCountRow}>
                    {isSurgeRow && (
                      <Icon name="delapouite/sparkles" size={11} color={TONE.surge} noShadow />
                    )}
                    <Text
                      style={[
                        st.stageCount,
                        isSurgeRow && st.stageCountSurge,
                        { fontSize: scaleText(11, textScale) },
                      ]}
                      numberOfLines={1}
                    >
                      {countLabel}
                    </Text>
                  </View>
                  <Text
                    style={[
                      st.stageTrait,
                      !isStart && !isSurgeRow && st.stageTraitAdded,
                      isSurgeRow && st.stageTraitSurge,
                      { fontSize: scaleText(startTraits.length >= 3 && isStart ? 11 : 12, textScale) },
                    ]}
                  >
                    {traitLabel}
                  </Text>
                </View>

                <View style={st.cardsStrip}>
                  {stage.cards.map((card, cardIdx) => (
                    <MiniTraitCard
                      key={`${stage.key}-c${cardIdx}`}
                      card={card}
                      singleCell={useSingleCell}
                      colorblind={colorblind}
                      patternUid={`${uid}-${stageIdx}-${cardIdx}`}
                      testID={`dimension-stage-${stageIdx}-card-${cardIdx}`}
                    />
                  ))}
                </View>
              </View>
            </React.Fragment>
          );
        })}
      </View>

      {/* Compact Surge callout when Surge bursts a trait already shown as a permanent stage */}
      {showSurge && !surgeAddsNewTrait && (
        <View testID={surgeTestID} style={st.surgeStrip}>
          <Icon name="delapouite/sparkles" size={13} color={TONE.surge} noShadow />
          <Text style={[st.surgeStripText, { fontSize: scaleText(11.5, textScale) }]}>
            <Text style={st.surgeStripLabel}>Trait Surge: </Text>
            {`+${TRAIT_DISPLAY_NAME[surgeTrait]} bursts in early`}
          </Text>
        </View>
      )}

      {/* Optional Multi-Wave Overrides (e.g. Hydra Heads II & III) */}
      {extraWaves.length > 0 && (
        <View style={st.wavesWrap} testID="dimension-ladder-waves">
          {extraWaves.map((w, idx) => {
            const wStart = w.profile.start.length;
            const wPeak = Math.min(5, wStart + w.profile.steps.length);
            const adds = w.profile.steps.map(s => `+${TRAIT_DISPLAY_NAME[s.addTrait]}`).join(', ');
            return (
              <Text
                key={`${w.foeName}-${idx}`}
                style={[st.waveLine, { fontSize: scaleText(11, textScale) }]}
                numberOfLines={1}
              >
                {`Wave ${idx + 2} (${w.foeName}): ${traitCountLabel(wStart)}${wPeak > wStart ? ` → ${traitCountLabel(wPeak)} (${adds})` : ''}`}
              </Text>
            );
          })}
        </View>
      )}
    </View>
  );
};

const st = StyleSheet.create({
  card: {
    borderRadius: 10,
    borderWidth: 1.25,
    borderColor: '#CEBC9E',
    backgroundColor: PAPER.creamDeep,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 7,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
    minWidth: 0,
  },
  headerTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.inkMuted,
    letterSpacing: 0.7,
    flexShrink: 1,
  },
  rangePill: {
    backgroundColor: PAPER.cream,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: PAPER.kraftDark,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    flexShrink: 0,
  },
  rangePillText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  stagesList: {
    gap: 0,
  },
  connectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    height: 13,
  },
  connectorTrack: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  connectorCardsSpan: {
    flex: 1,
    maxWidth: 208,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectorArrow: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    lineHeight: 12,
    fontWeight: '900',
    color: PAPER.inkSoft,
  },
  connectorArrowSurge: {
    color: TONE.surge,
  },
  stageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PAPER.cream,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D6C4A6',
    paddingHorizontal: 8,
    paddingVertical: 5.5,
  },
  stageRowStart: {
    backgroundColor: '#FAF4E8',
  },
  stageRowSurge: {
    backgroundColor: PAPER.roseBanner,
    borderColor: TONE.surge,
  },
  stageMeta: {
    flexShrink: 0,
    justifyContent: 'center',
    gap: 1.5,
  },
  stageCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  stageCount: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.inkMuted,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  stageCountSurge: {
    color: '#9D174D',
  },
  stageTrait: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: INK,
    lineHeight: 15,
  },
  stageTraitAdded: {
    color: '#9A3412',
  },
  stageTraitSurge: {
    color: '#831843',
  },
  cardsStrip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
    minWidth: 0,
  },
  miniCardCol: {
    flex: 1,
    maxWidth: 66,
    alignItems: 'center',
    gap: 1.5,
  },
  miniCardFace: {
    width: '100%',
    aspectRatio: 1.46,
    borderRadius: 6,
    borderWidth: 1.25,
    borderBottomWidth: 2.25,
    paddingHorizontal: 3,
    paddingVertical: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cbLetter: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    lineHeight: 12,
    fontWeight: '900',
  },
  surgeStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PAPER.roseBanner,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: TONE.surge,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  surgeStripText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#831843',
    flexShrink: 1,
    lineHeight: 16,
  },
  surgeStripLabel: {
    fontWeight: '900',
    color: '#831843',
  },
  wavesWrap: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(140, 108, 68, 0.25)',
    paddingTop: 5,
    gap: 2,
  },
  waveLine: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.inkMuted,
    fontVariant: ['tabular-nums'],
  },
});

export default DimensionLadderCard;
