/**
 * Pre-Fight Dynamic Enemy Dimensions Ladder Card (`DimensionLadderCard`).
 *
 * Shown on both **Adventure Level Preview** (`LevelPreview.tsx`) and
 * **Starfall Summit Encounter Preview** (`SpireEncounterPreview.tsx`).
 *
 * Plain-English, scannable papercraft cardstock panel showing:
 *  - Starting Board & Locked Visual Look (e.g. `Starts 1D · Number (All Blue Bolts) · ×1`)
 *    so players can pick fighters & weapons that exploit the locked visual signature.
 *  - Horizontal Escalation Ladder chips (`1D (×1) → 2D +Color (×4) → 3D +Shape (×16)`)
 *    with crisp time/move triggers.
 *  - Highlighted Amber Experimental Fast-Track Gate callout(s) with slow fallback
 *    (e.g. `Fast-Track: Light 2 cards on fire → 2D (+Color) early (or 38s)`).
 *  - Generalized Trait Surge badge (`Trait Surge: +Shading (+1D · ×4 burst)`).
 *  - Optional multi-wave summary for multi-head bosses (e.g. 5-5 The Hydra).
 *
 * Guardrails:
 *  - Flat non-interactive cardstock info surface (Clarity Principle 2: zero button chrome).
 *  - Plain English, zero raw OS emojis, ONLY registered `ICON_REGISTRY` icons.
 *  - All text >= 11px (`MIN_READABLE_FONT_PX`) with `MONO_FONT` + `tabular-nums`.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { PaperTextureLayer } from '@/components/papercraft';
import type { AttributeName, Color, Shape, Shading } from '@/types';
import { useColorblind } from '@/utils/cardColors';
import {
  COLOR_BADGE_LETTER,
  formatColorName,
  formatShapeName,
} from '@/utils/cardVisuals';
import { PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { SURGE_RULES } from '../data/rules';
import {
  defaultLockedValue,
  DIMENSION_MULTIPLIER_BASE,
  dimensionMultiplierFor,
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

const formatMult = (dim: number): string => `×${dimensionMultiplierFor(dim).toLocaleString()}`;

const formatMoves = (n: number): string => (n === 1 ? '1 move' : `${n} moves`);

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
 * Formats the starting board's locked visual look in natural grandma-friendly English
 * (e.g. `"All Blue Bolts"`, `"All 1 Orange Circle"`, `"All Striped Triangles"`, `"All Circles"`).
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

const formatStepTiming = (step: DimensionStep): string | null => {
  if (step.gate) {
    if (step.gate.fallbackSec !== undefined) return `or ${step.gate.fallbackSec}s`;
    if (step.gate.fallbackMoves !== undefined) return `or ${formatMoves(step.gate.fallbackMoves)}`;
    return 'Fast-Track';
  }
  if (step.atSec !== undefined) return `${step.atSec}s`;
  if (step.atMoves !== undefined) return formatMoves(step.atMoves);
  return null;
};

const formatGateFallback = (step: DimensionStep): string | null => {
  const g = step.gate;
  if (!g) return null;
  if (g.fallbackSec !== undefined) return `or ${g.fallbackSec}s`;
  if (g.fallbackMoves !== undefined) return `or ${formatMoves(g.fallbackMoves)}`;
  return null;
};

const resolveSurgeTrait = (profile: DimensionProfile | null | undefined): AttributeName => {
  if (profile?.surge?.trait) return profile.surge.trait;
  const finalTraits = new Set<AttributeName>([
    ...(profile?.start ?? []),
    ...(profile?.steps.map(s => s.addTrait) ?? []),
  ]);
  return SURGE_TRAIT_PRIORITY.find(t => !finalTraits.has(t)) ?? 'shading';
};

export const DimensionLadderCard: React.FC<DimensionLadderCardProps> = ({
  profile,
  waveProfiles,
  hasShadingSurge = false,
  suppressSurgeBadge = false,
  colorblind: colorblindProp,
  testID = 'dimension-ladder-card',
  surgeTestID = 'preview-shading-surge',
}) => {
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
  const startDim = Math.max(1, startTraits.length);
  const peakStepDim = Math.min(5, startDim + steps.length);
  const peakWithSurgeDim = hasSurge && peakStepDim < 4 ? peakStepDim + 1 : peakStepDim;

  const startTraitNames = startTraits.map(t => TRAIT_DISPLAY_NAME[t]).join(', ');
  const lockedLook = formatLockedLookSummary(
    startTraits,
    primary?.locks,
    steps,
    hasSurge,
    primary?.surge?.trait,
    colorblind
  );

  const startCountLabel = traitCountLabel(startDim);
  const openingLine = lockedLook
    ? `Starts ${startCountLabel} · ${startTraitNames} (${lockedLook}) · ${formatMult(startDim)}`
    : `Starts ${startCountLabel} · ${startTraitNames} · ${formatMult(startDim)}`;

  const gateSteps = steps
    .map((step, index) => ({ step, targetDim: Math.min(5, startDim + index + 1) }))
    .filter((entry): entry is { step: DimensionStep & { gate: NonNullable<DimensionStep['gate']> }; targetDim: number } =>
      Boolean(entry.step.gate)
    );

  const surgeTrait = resolveSurgeTrait(primary);
  const surgeTraitName = TRAIT_DISPLAY_NAME[surgeTrait];
  const surgeSec = Math.round((primary?.surge?.surgeMs ?? SURGE_RULES.surgeMs) / 1000);
  const calmSec = Math.round((primary?.surge?.calmMs ?? SURGE_RULES.calmMs) / 1000);

  const extraWaves = (waveProfiles ?? []).slice(1);

  return (
    <View
      testID={testID}
      style={st.card}
      accessibilityLabel={`${openingLine}${steps.length > 0 ? `. Escalates to ${traitCountLabel(peakStepDim)} ${formatMult(peakStepDim)}.` : ''}`}
    >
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
            {peakWithSurgeDim > startDim
              ? `${formatMult(startDim)} → ${formatMult(peakWithSurgeDim)}`
              : `${startCountLabel} · ${formatMult(startDim)}`}
          </Text>
        </View>
      </View>

      {/* Starting Board & Locked Visual Signature */}
      <View style={st.startRow} testID="dimension-ladder-start">
        {lockedLook && <Icon name="lorc/padlock" size={12} color={PAPER.inkMuted} noShadow />}
        <Text style={[st.startText, { fontSize: scaleText(12, textScale) }]}>
          {openingLine}
        </Text>
      </View>

      {/* Horizontal Escalation Steps */}
      {steps.length > 0 && (
        <View style={st.stepsRow} testID="dimension-ladder-steps">
          <View style={[st.stepChip, st.stepChipStart]} testID="dimension-step-start">
            <Text style={[st.stepChipMain, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
              {`${startCountLabel} (${formatMult(startDim)})`}
            </Text>
          </View>

          {steps.map((step, idx) => {
            const targetDim = Math.min(5, startDim + idx + 1);
            const timing = formatStepTiming(step);
            const isGate = Boolean(step.gate);
            return (
              <React.Fragment key={`${step.addTrait}-${idx}`}>
                <Text style={st.stepArrow} importantForAccessibility="no">
                  →
                </Text>
                <View
                  testID={`dimension-step-${idx + 1}`}
                  style={[st.stepChip, isGate && st.stepChipGate]}
                >
                  <View style={st.stepChipHead}>
                    {isGate && (
                      <Icon name="lorc/power-lightning" size={11} color="#B45309" noShadow />
                    )}
                    <Text
                      style={[
                        st.stepChipMain,
                        isGate && st.stepChipMainGate,
                        { fontSize: scaleText(11, textScale) },
                      ]}
                      numberOfLines={1}
                    >
                      {`${traitCountLabel(targetDim)} +${TRAIT_DISPLAY_NAME[step.addTrait]} (${formatMult(targetDim)})`}
                    </Text>
                  </View>
                  {timing && (
                    <Text
                      style={[
                        st.stepChipSub,
                        isGate && st.stepChipSubGate,
                        { fontSize: scaleText(11, textScale) },
                      ]}
                      numberOfLines={1}
                    >
                      {timing}
                    </Text>
                  )}
                </View>
              </React.Fragment>
            );
          })}
        </View>
      )}

      {/* Experimental Fast-Track Conditional Gate Callouts */}
      {gateSteps.map(({ step, targetDim }, idx) => {
        const fallback = formatGateFallback(step);
        return (
          <View
            key={`gate-${step.addTrait}-${idx}`}
            testID={`dimension-ladder-gate-${idx}`}
            style={st.gateCallout}
          >
            <Icon name="lorc/power-lightning" size={14} color="#B45309" noShadow />
            <Text style={[st.gateCalloutText, { fontSize: scaleText(11.5, textScale) }]}>
              <Text style={st.gateCalloutLabel}>Fast-Track: </Text>
              {`${step.gate.label} → ${traitCountLabel(targetDim)} (+${TRAIT_DISPLAY_NAME[step.addTrait]}) early`}
              {fallback ? ` (${fallback})` : ''}
            </Text>
          </View>
        );
      })}

      {/* Generalized Trait Surge Badge */}
      {hasSurge && !suppressSurgeBadge && (
        <View testID={surgeTestID} style={st.surgeBanner}>
          <Icon name="delapouite/sparkles" size={14} color={TONE.surge} noShadow />
          <Text style={[st.surgeBannerText, { fontSize: scaleText(11.5, textScale) }]}>
            <Text style={st.surgeBannerLabel}>Trait Surge: </Text>
            {`+${surgeTraitName} (×${DIMENSION_MULTIPLIER_BASE} burst · ${surgeSec}s every ${calmSec}s)`}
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
                {`Wave ${idx + 2} (${w.foeName}): ${traitCountLabel(wStart)}${wPeak > wStart ? ` → ${traitCountLabel(wPeak)} (${adds})` : ` (${formatMult(wStart)})`}`}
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
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 6,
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
  startRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  startText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: INK,
    flexShrink: 1,
    lineHeight: 17,
  },
  stepsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  stepChip: {
    backgroundColor: PAPER.cream,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: PAPER.kraftDark,
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    gap: 1,
  },
  stepChipStart: {
    backgroundColor: '#F6EEDF',
  },
  stepChipGate: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D97706',
  },
  stepChipHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  stepChipMain: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: INK,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  stepChipMainGate: {
    color: '#78350F',
  },
  stepChipSub: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.inkMuted,
    fontVariant: ['tabular-nums'],
  },
  stepChipSubGate: {
    color: '#92400E',
  },
  stepArrow: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.inkSoft,
  },
  gateCallout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#D97706',
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  gateCalloutText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#78350F',
    flexShrink: 1,
    lineHeight: 16,
  },
  gateCalloutLabel: {
    fontWeight: '900',
    color: '#92400E',
  },
  surgeBanner: {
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
  surgeBannerText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#831843',
    flexShrink: 1,
    lineHeight: 16,
  },
  surgeBannerLabel: {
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
