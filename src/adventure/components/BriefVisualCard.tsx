/**
 * Visual-first hero card for the pre-battle `Brief` tab.
 * Shows what is new or signature on THIS level in ONE bespoke, natural-voice sentence
 * paired with an authentic miniature in-game visual (Counter Bar, Time Bomb card,
 * Hint button + glowing card, Snare arrow, Face-Down card, Armored card, Hearts, Trios, etc.).
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Circle, Line, Path, Polygon, Svg } from 'react-native-svg';
import { SNARE_ROTATION } from '@/components/Card';
import Icon from '@/components/Icon';
import { CraftIcon, PaperSurface } from '@/components/papercraft';
import { CARD_PALETTES } from '@/utils/cardColors';
import { PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import {
  MECHANIC_VISUAL_DEFAULTS,
  getLevelBrief,
  type BriefVisualKind,
  type CounterDebutBriefDef,
} from '../data/levelBriefs';
import type { LevelDef, MechanicDef, ParrySpec } from '../types';
import { isSvgEl } from './armoryHudShared';
import { Btn, INK } from './ui';

export interface BriefVisualCardProps {
  level: LevelDef;
  mech: MechanicDef;
  foeName: string;
  isNew: boolean;
  displayMoves?: number;
  displayTimer?: number;
  displayHearts: number;
  parrySpec?: ParrySpec | null;
  practice?: boolean;
  onMore?: () => void;
  onOpenCamp?: (tab: NonNullable<MechanicDef['camp']>['tab']) => void;
  testID?: string;
}

const HAS_SVG = isSvgEl(Svg) && isSvgEl(Path) && isSvgEl(Circle) && isSvgEl(Polygon) && isSvgEl(Line);
const CARD_HEX = CARD_PALETTES.standard.light;

const resolveBriefVisual = (
  p: BriefVisualCardProps
): {
  kind: BriefVisualKind;
  headline: string;
  sentence: string;
  badgeText?: string;
  counterRuleLabel?: string;
} => {
  const { level, mech, displayMoves, displayTimer, displayHearts, practice } = p;

  if (practice) {
    const practiceBrief = getLevelBrief(level.id);
    return {
      kind: 'practice',
      headline: practiceBrief?.headline ?? 'Practice Arena',
      sentence:
        practiceBrief?.sentence ??
        'No clock, no move limit, and endless hearts — test any fighter, weapon belt, or evolution at your own pace.',
    };
  }

  // Always prefer the hand-crafted per-level brief (whether `isNew` is true or false).
  // Never fall back to repetitive "Defeat X before the clock runs out" or Counter spam.
  const bespoke = getLevelBrief(level.id);
  if (bespoke) {
    const heartCount = Math.max(1, displayHearts || 3);
    const headline =
      level.introduces === 'hearts' && heartCount !== 3 ? `${heartCount} Hearts` : bespoke.headline;
    const sentence =
      level.introduces === 'hearts' && heartCount !== 3
        ? `You have ${heartCount} hearts — wrong matches cost 1!`
        : bespoke.sentence;
    const badgeText =
      level.introduces === 'timer' && displayTimer ? `${displayTimer}s` : bespoke.badgeText;
    return {
      kind: bespoke.visual,
      headline,
      sentence,
      badgeText,
      counterRuleLabel: bespoke.counterRuleLabel,
    };
  }

  // Fallback for synthetic/test levels not in the campaign table: match `mech` directly.
  const mechVisual = MECHANIC_VISUAL_DEFAULTS[mech.id];
  if (mechVisual) {
    return {
      kind: mechVisual.visual,
      headline: mech.title,
      sentence: mech.tagline,
      badgeText:
        mechVisual.visual === 'timer' && displayTimer
          ? `${displayTimer}s`
          : mechVisual.visual === 'bomb' && level.rules.hazards?.timeBombs?.seconds
            ? `${level.rules.hazards.timeBombs.seconds}s`
            : mechVisual.badgeText,
      counterRuleLabel: mechVisual.counterRuleLabel,
    };
  }

  if (displayMoves) {
    return {
      kind: 'moves',
      headline: mech.title,
      sentence: mech.tagline,
      badgeText: `${displayMoves}`,
    };
  }

  return {
    kind: 'mechanic',
    headline: mech.title,
    sentence: mech.tagline,
  };
};

const MiniShapeGlyph: React.FC<{
  shape: 'triangle' | 'circle' | 'bolt';
  color: string;
  shading?: 'solid' | 'striped' | 'open';
  size?: number;
}> = ({ shape, color, shading = 'solid', size = 15 }) => {
  if (!HAS_SVG) {
    return (
      <View
        style={{
          width: size * 0.7,
          height: size * 0.7,
          borderRadius: shape === 'circle' ? size : 3,
          backgroundColor: shading === 'open' ? 'transparent' : color,
          borderWidth: 2,
          borderColor: color,
        }}
      />
    );
  }
  const fill = shading === 'solid' ? color : shading === 'striped' ? `${color}40` : 'none';
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20">
      {shape === 'circle' && (
        <>
          <Circle cx={10} cy={10} r={7.2} fill={fill} stroke={color} strokeWidth={2.2} />
          {shading === 'striped' && (
            <>
              <Line x1={5} y1={8} x2={15} y2={8} stroke={color} strokeWidth={1.6} />
              <Line x1={5} y1={12} x2={15} y2={12} stroke={color} strokeWidth={1.6} />
            </>
          )}
        </>
      )}
      {shape === 'triangle' && (
        <Polygon
          points="10,2.5 17.5,16.8 2.5,16.8"
          fill={fill}
          stroke={color}
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
      )}
      {shape === 'bolt' && (
        <Path
          d="M 11.8 2 L 5 11.2 H 10.2 L 8.2 18 L 15 8.8 H 9.8 Z"
          fill={fill}
          stroke={color}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
      )}
    </Svg>
  );
};

const MiniTrioVisual: React.FC<{
  variant: 'unique' | 'number' | 'rainbow' | 'shading';
  badgeText?: string;
  wide?: boolean;
}> = ({ variant, badgeText, wide }) => {
  const cardStyle = wide ? st.miniCardWide : st.miniCard;
  const glyphSize = wide ? 22 : 17;

  if (variant === 'number') {
    return (
      <View style={st.trioRow} testID="brief-visual-trio-number">
        {[1, 2, 3].map(n => (
          <View key={n} style={cardStyle}>
            <View style={st.miniCardStack}>
              {Array.from({ length: n }, (_, idx) => (
                <MiniShapeGlyph
                  key={idx}
                  shape="circle"
                  color={CARD_HEX.green}
                  size={wide ? (n === 3 ? 10 : n === 2 ? 12 : 15) : n === 3 ? 8 : n === 2 ? 10 : 12}
                />
              ))}
            </View>
            <Text style={st.miniCardNum}>{n}</Text>
          </View>
        ))}
      </View>
    );
  }
  if (variant === 'shading') {
    const shades: ('solid' | 'striped' | 'open')[] = ['solid', 'striped', 'open'];
    return (
      <View style={st.visualStack} testID="brief-visual-trio-shading">
        <View style={st.trioRow}>
          {shades.map(sh => (
            <View key={sh} style={cardStyle}>
              <MiniShapeGlyph shape="circle" color={CARD_HEX.purple} shading={sh} size={glyphSize} />
            </View>
          ))}
        </View>
        {badgeText ? (
          <View style={st.stagePillPurple}>
            <Text style={st.stagePillLightText}>SURGE {badgeText}</Text>
          </View>
        ) : null}
      </View>
    );
  }
  if (variant === 'rainbow') {
    const colors = [CARD_HEX.red, CARD_HEX.green, CARD_HEX.purple];
    return (
      <View style={st.trioRow} testID="brief-visual-trio-rainbow">
        {colors.map((c, idx) => (
          <View key={idx} style={cardStyle}>
            <MiniShapeGlyph shape="circle" color={c} size={glyphSize} />
          </View>
        ))}
      </View>
    );
  }
  const items: { shape: 'triangle' | 'circle' | 'bolt'; color: string }[] = [
    { shape: 'triangle', color: CARD_HEX.red },
    { shape: 'circle', color: CARD_HEX.green },
    { shape: 'bolt', color: CARD_HEX.purple },
  ];
  return (
    <View style={st.trioRow} testID="brief-visual-trio-unique">
      {items.map((it, idx) => (
        <View key={idx} style={cardStyle}>
          <MiniShapeGlyph shape={it.shape} color={it.color} size={glyphSize} />
        </View>
      ))}
    </View>
  );
};

export interface BriefHeroGraphicProps {
  kind: BriefVisualKind;
  mech?: Pick<MechanicDef, 'icon' | 'title'>;
  displayHearts?: number;
  badgeText?: string;
  counterRuleLabel?: string;
  /** Larger showcase mode reused inside `MechanicIntro` ("See details"). */
  size?: 'compact' | 'showcase';
}

/**
 * Reusable authentic miniature in-game graphic for both `BriefVisualCard` (compact)
 * and `MechanicIntro` ("See details", showcase) so the visual language is 100% unified.
 */
export const BriefHeroGraphic: React.FC<BriefHeroGraphicProps> = ({
  kind,
  mech,
  displayHearts = 3,
  badgeText,
  counterRuleLabel,
  size = 'compact',
}) => {
  const wide = size === 'showcase';
  const stageBase = wide ? st.graphicStageShowcase : st.graphicStage;

  switch (kind) {
    case 'hearts': {
      const count = Math.min(5, Math.max(1, displayHearts || 3));
      return (
        <View style={[stageBase, st.stageRose]} testID="brief-visual-hearts">
          <View style={st.heartsRow}>
            {Array.from({ length: count }, (_, i) => (
              <CraftIcon key={i} name="heart" size={wide ? 28 : count > 3 ? 19 : 24} />
            ))}
          </View>
          <View style={st.stagePillRose}>
            <Text style={st.stagePillRoseText}>MISS = −1♥</Text>
          </View>
        </View>
      );
    }

    case 'trio_unique':
      return (
        <View style={[stageBase, st.stageWarm]}>
          <MiniTrioVisual variant="unique" wide={wide} />
        </View>
      );

    case 'trio_number':
      return (
        <View style={[stageBase, st.stageSky]}>
          <MiniTrioVisual variant="number" wide={wide} />
        </View>
      );

    case 'trio_rainbow':
      return (
        <View style={[stageBase, st.stageWarm]}>
          <MiniTrioVisual variant="rainbow" wide={wide} />
        </View>
      );

    case 'trio_shading':
      return (
        <View style={[stageBase, st.stageLavender]}>
          <MiniTrioVisual variant="shading" badgeText={badgeText} wide={wide} />
        </View>
      );

    case 'counter': {
      const ruleText = counterRuleLabel ?? 'ANY MATCH';
      return (
        <View style={[stageBase, st.stageGold]} testID="brief-visual-counter">
          {/* Authentic miniature bottom Counter Bar matching ParryIntentBar.tsx */}
          <View style={[st.counterMiniBar, wide && st.counterMiniBarWide]} testID="brief-counter-bar-preview">
            <View style={st.counterMiniFill} />
            <View style={st.counterMiniPerfectZone}>
              <Text style={st.counterMiniStar}>★</Text>
            </View>
            <View style={st.counterMiniStitch} />
            <View style={st.counterMiniContent}>
              <CraftIcon name="swords" size={wide ? 15 : 12} />
              <Text style={[st.counterMiniBarLabel, wide && st.counterMiniBarLabelWide]} numberOfLines={1}>
                {wide ? `PERFECT ★ · ${ruleText}` : '★ GOLD'}
              </Text>
            </View>
          </View>
          <View style={st.stagePillGold}>
            <Text style={st.stagePillInkText} numberOfLines={1}>
              {ruleText}
            </Text>
          </View>
        </View>
      );
    }

    case 'bomb': {
      const fuseLabel = badgeText ?? '10s';
      return (
        <View style={[stageBase, st.stageCrimson]} testID="brief-visual-bomb">
          {/* Authentic miniature Time Bomb playing card matching Card.tsx */}
          <View style={[st.featureMiniCard, st.bombMiniCard, wide && st.featureMiniCardWide]}>
            <MiniShapeGlyph shape="circle" color={CARD_HEX.red} size={wide ? 24 : 18} />
            <View style={st.bombCornerBadge}>
              <Icon name="lorc/time-bomb" size={wide ? 14 : 11} color="#FFFFFF" noShadow />
              <Text style={[st.bombCornerText, wide && st.bombCornerTextWide]}>{fuseLabel}</Text>
            </View>
          </View>
        </View>
      );
    }

    case 'hints': {
      const hintCount = badgeText ?? '3';
      return (
        <View style={[stageBase, st.stageGold]} testID="brief-visual-hints">
          <View style={st.pairRow}>
            {/* Authentic miniature golden Hint button matching HintButton.tsx */}
            <View style={[st.miniHintBtn, wide && st.miniHintBtnWide]} testID="brief-hint-btn-preview">
              <View style={st.miniHintStitch} />
              <Icon name="lorc/light-bulb" size={wide ? 16 : 13} color={INK} noShadow />
              <Text style={[st.miniHintCount, wide && st.miniHintCountWide]}>{hintCount}</Text>
            </View>
            {/* Glowing yellow hinted card matching Card.tsx styles.hint */}
            <View style={[st.miniCard, st.hintedMiniCard, wide && st.miniCardWide]}>
              <MiniShapeGlyph shape="triangle" color={CARD_HEX.green} size={wide ? 20 : 15} />
              <View style={st.hintGlowSpark}>
                <CraftIcon name="sparkles" size={10} />
              </View>
            </View>
          </View>
        </View>
      );
    }

    case 'snare':
      return (
        <View style={[stageBase, st.stageGold]} testID="brief-visual-snare">
          <View style={st.snareRow}>
            {/* Snared trap card (avoid) */}
            <View style={[st.miniCard, st.snaredMiniCard, wide && st.miniCardWide]}>
              <Icon name="lorc/wolf-trap" size={wide ? 18 : 14} color="#92400E" noShadow />
              <View style={st.snareCornerArrow}>
                <View testID="brief-snare-corner-arrow" style={{ transform: [{ rotate: SNARE_ROTATION.right }] }}>
                  <Icon name="delapouite/plain-arrow" size={9} color="#B45309" noShadow />
                </View>
              </View>
            </View>
            <View testID="brief-snare-bridge-arrow" style={{ transform: [{ rotate: SNARE_ROTATION.right }] }}>
              <Icon name="delapouite/plain-arrow" size={wide ? 16 : 13} color={PAPER.tealDark} noShadow />
            </View>
            {/* Safe target card (+8) */}
            <View style={[st.miniCard, st.safeDefuseMiniCard, wide && st.miniCardWide]}>
              <CraftIcon name="check-badge" size={wide ? 18 : 14} />
              <Text style={st.safeDefuseBonus}>+8</Text>
            </View>
          </View>
          {badgeText ? (
            <View style={st.stagePillDark}>
              <Text style={st.stagePillLightText}>{badgeText}</Text>
            </View>
          ) : null}
        </View>
      );

    case 'flip':
      return (
        <View style={[stageBase, st.stageWarm]} testID="brief-visual-flip">
          <View style={st.pairRow}>
            {/* Authentic dark-brown stitched Face-Down card matching Card.tsx */}
            <View style={[st.miniCard, st.faceDownMiniCard, wide && st.miniCardWide]}>
              <View style={st.faceDownMiniInner}>
                <Text style={[st.faceDownMiniQ, wide && st.faceDownMiniQWide]}>?</Text>
              </View>
            </View>
            <View style={[st.miniCard, wide && st.miniCardWide]}>
              <MiniShapeGlyph shape="bolt" color={CARD_HEX.purple} size={wide ? 20 : 15} />
            </View>
          </View>
          {badgeText ? (
            <View style={st.stagePillDark}>
              <Text style={st.stagePillLightText}>{badgeText}</Text>
            </View>
          ) : null}
        </View>
      );

    case 'armor':
      return (
        <View style={[stageBase, st.stageSky]} testID="brief-visual-armor">
          <View style={[st.featureMiniCard, st.armorMiniCard, wide && st.featureMiniCardWide]}>
            <View style={st.armorPipsRow} testID="brief-armor-pips">
              <Text style={st.armorPipHeart}>♥</Text>
              <Text style={st.armorPipHeart}>♥</Text>
              <Text style={st.armorPipHeart}>♥</Text>
            </View>
            <MiniShapeGlyph shape="circle" color={CARD_HEX.purple} size={wide ? 20 : 15} />
            <View style={st.armorShieldTag}>
              <Icon name="lorc/turtle-shell" size={10} color="#FFFFFF" noShadow />
              <Text style={st.armorShieldTagText}>{badgeText ?? '3 HITS'}</Text>
            </View>
          </View>
        </View>
      );

    case 'power_cards':
      return (
        <View style={[stageBase, st.stageGold]} testID="brief-visual-power">
          <View style={st.pairRow}>
            <View style={[st.miniCard, st.powerMiniCard, wide && st.miniCardWide]}>
              <Text style={[st.powerMiniLabel, wide && { fontSize: 15 }]}>+5</Text>
            </View>
            <View style={[st.miniCard, st.holoMiniCard, wide && st.miniCardWide]}>
              <CraftIcon name="sparkles" size={wide ? 18 : 14} />
              <Text style={st.holoMiniText}>HOLO</Text>
            </View>
          </View>
        </View>
      );

    case 'gold_card':
      return (
        <View style={[stageBase, st.stageGold]} testID="brief-visual-gold-card">
          <View style={[st.featureMiniCard, st.goldMiniCard, wide && st.featureMiniCardWide]}>
            <View style={st.goldCoinCorner}>
              <CraftIcon name="coin" size={10} />
              <Text style={st.goldCoinCornerText}>{badgeText ?? '+2¢'}</Text>
            </View>
            <MiniShapeGlyph shape="circle" color={CARD_HEX.red} size={wide ? 22 : 16} />
          </View>
        </View>
      );

    case 'weapon_belt':
      return (
        <View style={[stageBase, st.stageMint]} testID="brief-visual-weapon-belt">
          <View style={st.beltSlotRow}>
            {(['swords', 'flame', 'sparkles'] as const).map(ic => (
              <View key={ic} style={[st.beltMiniSlot, wide && st.beltMiniSlotWide]}>
                <CraftIcon name={ic} size={wide ? 18 : 13} />
              </View>
            ))}
          </View>
          <View style={st.stagePillMint}>
            <Text style={st.stagePillLightText}>AUTO-FIRE</Text>
          </View>
        </View>
      );

    case 'evolution':
      return (
        <View style={[stageBase, st.stageLavender]} testID="brief-visual-evolution">
          <View style={[st.evoGlowTile, wide && st.evoGlowTileWide]}>
            <Icon name="lorc/crystal-shine" size={wide ? 28 : 22} color="#6D28D9" noShadow />
          </View>
          <View style={st.stagePillPurple}>
            <Text style={st.stagePillLightText}>{badgeText ?? '∞ EVO'}</Text>
          </View>
        </View>
      );

    case 'big_hits':
      return (
        <View style={[stageBase, st.stageGold]} testID="brief-visual-big-hits">
          <CraftIcon name="fist" size={wide ? 32 : 26} />
          <View style={st.stagePillCrimson}>
            <Text style={st.stagePillLightText}>{badgeText ?? '12+'}</Text>
          </View>
        </View>
      );

    case 'dud':
      return (
        <View style={[stageBase, st.stageWarm]} testID="brief-visual-dud">
          <View style={st.pairRow}>
            <View style={[st.miniCard, st.dudMiniCard, wide && st.miniCardWide]}>
              <Icon name="lorc/cross-mark" size={wide ? 18 : 14} color="#78716C" noShadow />
            </View>
            <View style={[st.miniCard, wide && st.miniCardWide]}>
              <MiniShapeGlyph shape="triangle" color={CARD_HEX.red} size={wide ? 20 : 15} />
            </View>
          </View>
          <View style={st.stagePillDark}>
            <Text style={st.stagePillLightText}>DUD</Text>
          </View>
        </View>
      );

    case 'overshield':
      return (
        <View style={[stageBase, st.stageSky]} testID="brief-visual-overshield">
          <View style={st.pairRow}>
            <CraftIcon name="heart" size={wide ? 26 : 20} />
            <View style={st.overshieldBadge}>
              <Icon name="lorc/checked-shield" size={wide ? 22 : 18} color="#1D4ED8" noShadow />
            </View>
          </View>
          <View style={st.stagePillSky}>
            <Text style={st.stagePillLightText}>BLOCKS −1♥</Text>
          </View>
        </View>
      );

    case 'purity':
      return (
        <View style={[stageBase, st.stageMint]} testID="brief-visual-purity">
          <View style={st.purityRow}>
            <View style={[st.purityStep, st.purityStep1]}>
              <Text style={st.purityStepText}>1</Text>
            </View>
            <View style={[st.purityStep, st.purityStep2]}>
              <Text style={st.purityStepText}>2</Text>
            </View>
            <View style={[st.purityStep, st.purityStep3]}>
              <Text style={st.purityStepTextGold}>3★</Text>
            </View>
          </View>
          <View style={st.stagePillMint}>
            <Text style={st.stagePillLightText}>STEP UP</Text>
          </View>
        </View>
      );

    case 'sabotage':
      return (
        <View style={[stageBase, st.stageCrimson]} testID="brief-visual-sabotage">
          <View style={st.beltSlotRow}>
            {[0, 1, 2].map(idx => (
              <View key={idx} style={[st.beltMiniSlot, idx < 2 && st.beltMiniSlotJammed]}>
                <CraftIcon name={idx < 2 ? 'warning-tri' : 'swords'} size={13} />
              </View>
            ))}
          </View>
          <View style={st.stagePillCrimson}>
            <Text style={st.stagePillLightText}>{badgeText ?? '-50%'}</Text>
          </View>
        </View>
      );

    case 'waves':
      return (
        <View style={[stageBase, st.stageLavender]} testID="brief-visual-waves">
          <View style={st.wavesRow}>
            {[1, 2, 3].map(n => (
              <View key={n} style={[st.wavePip, n === 3 && st.wavePipBoss]}>
                <Text style={[st.wavePipText, n === 3 && st.wavePipTextBoss]}>{n}</Text>
              </View>
            ))}
          </View>
          <View style={st.stagePillDark}>
            <Text style={st.stagePillLightText}>{badgeText ?? '3 WAVES'}</Text>
          </View>
        </View>
      );

    case 'coin_rush':
      return (
        <View style={[stageBase, st.stageGold]} testID="brief-visual-coin-rush">
          <CraftIcon name="coin-stack" size={wide ? 32 : 26} />
          <View style={st.stagePillGold}>
            <Text style={st.stagePillInkText}>{badgeText ?? '+¢'} WAVES</Text>
          </View>
        </View>
      );

    case 'double_damage':
      return (
        <View style={[stageBase, st.stageCrimson]} testID="brief-visual-double-damage">
          <View style={st.pairRow}>
            <View style={st.doubleChipGold}>
              <CraftIcon name="swords" size={13} />
              <Text style={st.doubleChipGoldText}>2×</Text>
            </View>
            <View style={st.doubleChipRed}>
              <Icon name="lorc/broken-heart" size={13} color="#FFFFFF" noShadow />
              <Text style={st.doubleChipRedText}>2×</Text>
            </View>
          </View>
          {badgeText && badgeText !== '2×' ? (
            <View style={st.stagePillDark}>
              <Text style={st.stagePillLightText}>{badgeText}</Text>
            </View>
          ) : null}
        </View>
      );

    case 'vanish':
      return (
        <View style={[stageBase, st.stageRose]} testID="brief-visual-vanish">
          <View style={st.pairRow}>
            <View style={[st.miniCard, wide && st.miniCardWide]}>
              <MiniShapeGlyph shape="circle" color={CARD_HEX.green} size={wide ? 18 : 14} />
            </View>
            <View style={[st.miniCard, st.vanishMiniCard, wide && st.miniCardWide]}>
              <Text style={st.vanishMark}>−</Text>
            </View>
          </View>
          {badgeText ? (
            <View style={st.stagePillCrimson}>
              <Text style={st.stagePillLightText}>{badgeText}</Text>
            </View>
          ) : null}
        </View>
      );

    case 'shift':
      return (
        <View style={[stageBase, st.stageLavender]} testID="brief-visual-shift">
          <View style={st.snareRow}>
            <View style={[st.miniCard, wide && st.miniCardWide]}>
              <MiniShapeGlyph shape="circle" color={CARD_HEX.red} size={wide ? 18 : 14} />
            </View>
            <Icon name="lorc/cycle" size={wide ? 18 : 14} color="#6D28D9" noShadow />
            <View style={[st.miniCard, wide && st.miniCardWide]}>
              <MiniShapeGlyph shape="bolt" color={CARD_HEX.purple} size={wide ? 18 : 14} />
            </View>
          </View>
          {badgeText ? (
            <View style={st.stagePillPurple}>
              <Text style={st.stagePillLightText}>{badgeText}</Text>
            </View>
          ) : null}
        </View>
      );

    case 'inactivity':
      return (
        <View style={[stageBase, st.stageCrimson]} testID="brief-visual-inactivity">
          <CraftIcon name="stopwatch" size={wide ? 30 : 24} />
          <View style={st.stagePillCrimson}>
            <Text style={st.stagePillLightText}>{badgeText ?? '35s'}</Text>
          </View>
        </View>
      );

    case 'heal_foe':
      return (
        <View style={[stageBase, st.stageMint]} testID="brief-visual-heal-foe">
          <View style={st.miniHpBar}>
            <View style={st.miniHpFill} />
            <View style={st.miniHpHealGain} />
          </View>
          <View style={st.stagePillMint}>
            <Text style={st.stagePillLightText}>{badgeText ?? '+1/10s'}</Text>
          </View>
        </View>
      );

    case 'shuffle':
      return (
        <View style={[stageBase, st.stageSky]} testID="brief-visual-shuffle">
          <View style={st.shuffleWrap}>
            <View style={st.miniCardTiny} />
            <Icon name="lorc/cycle" size={wide ? 22 : 18} color="#1E4A7A" noShadow />
            <View style={st.miniCardTiny} />
          </View>
          {badgeText ? (
            <View style={st.stagePillSky}>
              <Text style={st.stagePillLightText}>{badgeText}</Text>
            </View>
          ) : null}
        </View>
      );

    case 'tentacle_lock':
      return (
        <View style={[stageBase, st.stageLavender]} testID="brief-visual-tentacle-lock">
          <View style={st.pairRow}>
            <View style={st.tentacleSlot}>
              <CraftIcon name="lock" size={14} />
            </View>
            <Icon name="delapouite/kraken-tentacle" size={wide ? 24 : 20} color="#5B21B6" noShadow />
          </View>
          <View style={st.stagePillPurple}>
            <Text style={st.stagePillLightText}>SNAP {badgeText ?? '×1.5'}</Text>
          </View>
        </View>
      );

    case 'boss':
      return (
        <View style={[stageBase, st.stageCrimson]} testID="brief-visual-boss">
          <View style={st.pairRow}>
            <CraftIcon name="crown" size={wide ? 30 : 24} />
            {mech?.icon ? <Icon name={mech.icon} size={wide ? 26 : 20} color="#7F1D1D" noShadow /> : null}
          </View>
          <View style={st.stagePillCrimson}>
            <Text style={st.stagePillLightText}>{badgeText ?? 'BOSS'}</Text>
          </View>
        </View>
      );

    case 'fighter_trial':
      return (
        <View style={[stageBase, st.stageGold]} testID="brief-visual-fighter-trial">
          {mech?.icon ? (
            <Icon name={mech.icon} size={wide ? 34 : 28} color={INK} noShadow />
          ) : (
            <CraftIcon name="star" size={wide ? 30 : 24} />
          )}
          {badgeText ? (
            <View style={st.stagePillGold}>
              <Text style={st.stagePillInkText}>{badgeText}</Text>
            </View>
          ) : null}
        </View>
      );

    case 'timer':
      return (
        <View style={[stageBase, st.stageSky]} testID="brief-visual-timer">
          <CraftIcon name="stopwatch" size={wide ? 30 : 25} />
          {badgeText ? (
            <View style={st.stagePillSky}>
              <Text style={st.stagePillLightText}>{badgeText}</Text>
            </View>
          ) : null}
        </View>
      );

    case 'moves':
      return (
        <View style={[stageBase, st.stageMint]} testID="brief-visual-moves">
          <Text style={st.bigMetricNumber}>{badgeText}</Text>
          <Text style={st.bigMetricSub}>MOVES</Text>
        </View>
      );

    case 'practice':
      return (
        <View style={[stageBase, st.stageGold]} testID="brief-visual-practice">
          <CraftIcon name="target" size={wide ? 32 : 28} />
          <View style={st.stagePillGold}>
            <Text style={st.stagePillInkText}>SANDBOX</Text>
          </View>
        </View>
      );

    default:
      return (
        <View style={[stageBase, st.stageWarm]} testID="brief-visual-mechanic">
          {mech?.icon ? (
            <Icon name={mech.icon} size={wide ? 34 : 28} color={INK} noShadow />
          ) : (
            <CraftIcon name="sparkles" size={wide ? 30 : 24} />
          )}
        </View>
      );
  }
};

/**
 * Slim companion card rendered ONLY on the two Counter-Bar debut levels (`1-6` Timing Counter,
 * `2-4` Specific Counter) so players see the exact bottom Counter Bar right on the Brief tab.
 */
export const CounterDebutCard: React.FC<{
  brief: CounterDebutBriefDef;
  isNew: boolean;
  onMore?: () => void;
  testID?: string;
}> = ({ brief, isNew, onMore, testID = 'preview-counter-intro' }) => {
  const textScale = useTextScale();
  return (
    <PaperSurface
      testID={testID}
      tone="cream"
      elevation="none"
      radius={13}
      borderWidth={1.5}
      borderColor={isNew ? PAPER.goldEdge : '#D8C7AE'}
      contentStyle={[st.card, isNew && st.cardNew]}
    >
      <View style={st.row}>
        <BriefHeroGraphic kind="counter" counterRuleLabel={brief.counterRuleLabel} />
        <View style={st.textCol}>
          <View style={st.headRow}>
            {isNew && (
              <View style={st.newPill}>
                <Text style={st.newPillText}>NEW</Text>
              </View>
            )}
            <Text style={[st.headline, { fontSize: scaleText(14.5, textScale) }]} numberOfLines={1}>
              {brief.headline}
            </Text>
          </View>
          <Text style={[st.sentence, { fontSize: scaleText(12.5, textScale), lineHeight: scaleText(17, textScale) }]}>
            {brief.sentence}
          </Text>
          {onMore ? (
            <View style={st.actionsRow}>
              <TouchableOpacity
                testID="preview-counter-more"
                onPress={onMore}
                activeOpacity={0.75}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={`See details about ${brief.headline}`}
                style={st.moreLink}
              >
                <Text style={st.moreLinkText}>See details ›</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </View>
    </PaperSurface>
  );
};

export const BriefVisualCard: React.FC<BriefVisualCardProps> = (props) => {
  const { mech, isNew, displayHearts, onMore, onOpenCamp, practice, testID = 'preview-lesson' } = props;
  const textScale = useTextScale();
  const resolved = resolveBriefVisual(props);

  return (
    <PaperSurface
      testID={testID}
      tone="cream"
      elevation="none"
      radius={13}
      borderWidth={1.5}
      borderColor={isNew ? PAPER.goldEdge : '#D8C7AE'}
      contentStyle={[st.card, isNew && st.cardNew]}
    >
      <View style={st.row} testID="preview-brief-visual-card">
        <BriefHeroGraphic
          kind={resolved.kind}
          mech={mech}
          displayHearts={displayHearts}
          badgeText={resolved.badgeText}
          counterRuleLabel={resolved.counterRuleLabel}
        />
        <View style={st.textCol}>
          <View style={st.headRow}>
            {isNew && !practice && (
              <View testID="preview-lesson-new-tag" style={st.newPill}>
                <Text style={st.newPillText}>NEW</Text>
              </View>
            )}
            <Text style={[st.headline, { fontSize: scaleText(15, textScale) }]} numberOfLines={1}>
              {resolved.headline}
            </Text>
          </View>
          <Text style={[st.sentence, { fontSize: scaleText(12.5, textScale), lineHeight: scaleText(17, textScale) }]}>
            {resolved.sentence}
          </Text>
          {(!practice && onMore) || (mech.camp && onOpenCamp) ? (
            <View style={st.actionsRow}>
              {!practice && onMore && (
                <TouchableOpacity
                  testID="preview-lesson-more"
                  onPress={onMore}
                  activeOpacity={0.75}
                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel={`See details about ${mech.title}`}
                  style={st.moreLink}
                >
                  <Text style={st.moreLinkText}>See details ›</Text>
                </TouchableOpacity>
              )}
              {mech.camp && onOpenCamp && (
                <Btn
                  testID="preview-lesson-camp"
                  small
                  variant="secondary"
                  icon="lorc/campfire"
                  label={mech.camp.label}
                  onPress={() => onOpenCamp(mech.camp!.tab)}
                />
              )}
            </View>
          ) : null}
        </View>
      </View>
    </PaperSurface>
  );
};

const st = StyleSheet.create({
  card: { paddingHorizontal: 11, paddingVertical: 10 },
  cardNew: { backgroundColor: '#FFFBF0' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  graphicStage: {
    width: 98,
    minHeight: 72,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 6,
    gap: 4,
    flexShrink: 0,
  },
  graphicStageShowcase: {
    width: '100%',
    minHeight: 92,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  stageWarm: { backgroundColor: '#FBF1DA', borderColor: '#DCC49C' },
  stageRose: { backgroundColor: '#FEECEE', borderColor: '#E8A5AE' },
  stageSky: { backgroundColor: '#E7F3FC', borderColor: '#A9CBE8' },
  stageMint: { backgroundColor: '#E6F5EC', borderColor: '#9BCDB2' },
  stageLavender: { backgroundColor: '#F2ECFB', borderColor: '#C4B1E1' },
  stageGold: { backgroundColor: '#FEF3CC', borderColor: PAPER.goldEdge },
  stageCrimson: { backgroundColor: '#FDE8E8', borderColor: '#E09B9B' },
  visualStack: { alignItems: 'center', justifyContent: 'center', gap: 4 },
  heartsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 2 },
  trioRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  pairRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  miniCard: {
    position: 'relative',
    width: 26,
    height: 38,
    borderRadius: 5.5,
    backgroundColor: '#F9F4E8',
    borderWidth: 1.25,
    borderBottomWidth: 2.5,
    borderColor: '#CBB594',
    borderBottomColor: '#AD916D',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  miniCardWide: {
    position: 'relative',
    width: 38,
    height: 52,
    borderRadius: 7,
    backgroundColor: '#F9F4E8',
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#CBB594',
    borderBottomColor: '#AD916D',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 3,
  },
  featureMiniCard: {
    position: 'relative',
    width: 58,
    height: 56,
    borderRadius: 8,
    backgroundColor: '#F9F4E8',
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#CBB594',
    borderBottomColor: '#AD916D',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 10,
  },
  featureMiniCardWide: {
    width: 82,
    height: 76,
    borderRadius: 10,
    paddingBottom: 14,
  },
  miniCardStack: { alignItems: 'center', justifyContent: 'center', gap: 1 },
  miniCardNum: { fontFamily: DISPLAY_FONT, fontSize: 8.5, fontWeight: '900', color: PAPER.inkMuted, marginTop: 1 },

  // Authentic Counter Bar preview (matches ParryIntentBar.tsx)
  counterMiniBar: {
    position: 'relative',
    width: 86,
    height: 28,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.crimson,
    borderBottomColor: PAPER.crimsonDark,
    backgroundColor: '#FAE2DF',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterMiniBarWide: {
    width: 240,
    height: 36,
    borderRadius: 10,
  },
  counterMiniFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '62%',
    backgroundColor: '#E89B96',
  },
  counterMiniPerfectZone: {
    position: 'absolute',
    right: '8%',
    top: 0,
    bottom: 0,
    width: '28%',
    backgroundColor: 'rgba(250, 204, 21, 0.85)',
    borderLeftWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: '#B45309',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterMiniStar: { fontSize: 9, fontWeight: '900', color: '#78350F' },
  counterMiniStitch: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    left: 2.5,
    right: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(153, 41, 37, 0.42)',
  },
  counterMiniContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 4,
    zIndex: 3,
  },
  counterMiniBarLabel: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 8.5, fontWeight: '900', color: '#7F1D1D', letterSpacing: 0.2 },
  counterMiniBarLabelWide: { fontSize: 11 },

  // Authentic Time Bomb card preview
  bombMiniCard: { borderColor: '#DC2626', borderBottomColor: '#991B1B' },
  bombCornerBadge: {
    position: 'absolute',
    bottom: -4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2.5,
    backgroundColor: '#DC2626',
    borderRadius: 999,
    borderWidth: 1.25,
    borderColor: '#7F1D1D',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  bombCornerText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  bombCornerTextWide: { fontSize: 11.5 },

  // Authentic Hints button + glowing hinted card
  miniHintBtn: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2.5,
    minWidth: 38,
    height: 30,
    paddingHorizontal: 7,
    borderRadius: 8,
    backgroundColor: PAPER.gold,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.goldEdge,
    borderBottomColor: '#8B6210',
  },
  miniHintBtnWide: { minWidth: 54, height: 38, gap: 4, paddingHorizontal: 10 },
  miniHintStitch: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    left: 2,
    right: 2,
    borderRadius: 5,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 79, 14, 0.45)',
  },
  miniHintCount: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: INK },
  miniHintCountWide: { fontSize: 14 },
  hintedMiniCard: {
    backgroundColor: '#FBE588',
    borderColor: '#DFBF58',
    borderBottomColor: '#C8A444',
  },
  hintGlowSpark: { position: 'absolute', top: -4, right: -4 },

  // Authentic Snare card -> arrow -> safe defuse card
  snareRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  snaredMiniCard: { backgroundColor: '#FEF3C7', borderColor: '#B45309', borderBottomColor: '#92400E' },
  snareCornerArrow: { position: 'absolute', bottom: 1, right: 1 },
  safeDefuseMiniCard: { backgroundColor: '#ECFDF5', borderColor: '#0F766E', borderBottomColor: '#115E59', gap: 1 },
  safeDefuseBonus: { fontFamily: DISPLAY_FONT, fontSize: 8.5, fontWeight: '900', color: '#0F766E' },

  // Authentic Face-Down card (matches Card.tsx styles.faceDownCard)
  faceDownMiniCard: { backgroundColor: '#5B4533', borderColor: '#3A2B1F', borderBottomColor: '#2B1F15', padding: 3 },
  faceDownMiniInner: {
    flex: 1,
    width: '100%',
    borderRadius: 3,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(251, 246, 234, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceDownMiniQ: { fontFamily: DISPLAY_FONT, fontSize: 15, fontWeight: '900', color: PAPER.cream },
  faceDownMiniQWide: { fontSize: 22 },

  // Authentic Armored triple-hit card
  armorMiniCard: { borderColor: '#2563EB', borderBottomColor: '#1E3A8A', paddingTop: 2, gap: 1 },
  armorPipsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  armorPipHeart: { fontSize: 9.5, lineHeight: 11, fontWeight: '900', color: '#DC2626' },
  armorShieldTag: {
    position: 'absolute',
    bottom: -4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#1E3A8A',
    borderRadius: 999,
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
  },
  armorShieldTagText: { fontFamily: DISPLAY_FONT, fontSize: 8, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.3 },

  // Power / Holo / Gold cards
  powerMiniCard: { width: 32, height: 40, backgroundColor: '#FEF3C7', borderColor: PAPER.goldDark, borderBottomColor: '#92400E', borderWidth: 1.5 },
  powerMiniLabel: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: '#92400E' },
  holoMiniCard: { width: 34, height: 40, backgroundColor: '#FAF5FF', borderColor: '#7C3AED', borderBottomColor: '#5B21B6', borderWidth: 1.5, gap: 1 },
  holoMiniText: { fontFamily: DISPLAY_FONT, fontSize: 7.5, fontWeight: '900', color: '#5B21B6', letterSpacing: 0.3 },
  goldMiniCard: { borderColor: PAPER.goldDark, borderBottomColor: '#92400E', paddingBottom: 0, paddingTop: 10 },
  goldCoinCorner: {
    position: 'absolute',
    top: -4,
    left: -4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#FFD54A',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#92400E',
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  goldCoinCornerText: { fontFamily: DISPLAY_FONT, fontSize: 8.5, fontWeight: '900', color: '#451A03' },

  // Belt / Evolution / Dud / Overshield / Purity / Waves / Double / Vanish / Heal / Shuffle / Tentacle
  beltSlotRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  beltMiniSlot: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: '#F9F4E8',
    borderWidth: 1.25,
    borderBottomWidth: 2,
    borderColor: '#CBB594',
    alignItems: 'center',
    justifyContent: 'center',
  },
  beltMiniSlotWide: { width: 34, height: 34, borderRadius: 8 },
  beltMiniSlotJammed: { backgroundColor: '#FEE2E2', borderColor: '#DC2626' },
  evoGlowTile: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#FFFBEB',
    borderWidth: 2,
    borderColor: '#D97706',
    alignItems: 'center',
    justifyContent: 'center',
  },
  evoGlowTileWide: { width: 48, height: 48, borderRadius: 12 },
  dudMiniCard: { backgroundColor: '#E8E1D3', borderColor: '#A89B86', borderBottomColor: '#8C7F6C', opacity: 0.85 },
  overshieldBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#DBEAFE',
    borderWidth: 1.5,
    borderColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  purityRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 4 },
  purityStep: { width: 20, borderRadius: 5, alignItems: 'center', justifyContent: 'center', borderWidth: 1.2 },
  purityStep1: { height: 20, backgroundColor: '#F9F4E8', borderColor: '#A89B86' },
  purityStep2: { height: 27, backgroundColor: '#CCFBF1', borderColor: '#0F766E' },
  purityStep3: { height: 34, backgroundColor: PAPER.gold, borderColor: '#B45309' },
  purityStepText: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', color: PAPER.ink },
  purityStepTextGold: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', color: '#78350F' },
  wavesRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  wavePip: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wavePipBoss: { backgroundColor: '#7C3AED', borderColor: '#4C1D95' },
  wavePipText: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', color: PAPER.ink },
  wavePipTextBoss: { color: '#FFFFFF' },
  doubleChipGold: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: PAPER.gold,
    borderRadius: 7,
    borderWidth: 1.25,
    borderColor: '#92400E',
    paddingHorizontal: 5.5,
    paddingVertical: 3,
  },
  doubleChipGoldText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  doubleChipRed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#B91C1C',
    borderRadius: 7,
    borderWidth: 1.25,
    borderColor: '#7F1D1D',
    paddingHorizontal: 5.5,
    paddingVertical: 3,
  },
  doubleChipRedText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#FFFFFF' },
  vanishMiniCard: { backgroundColor: 'transparent', borderStyle: 'dashed', borderColor: '#DC2626', borderBottomWidth: 1.25 },
  vanishMark: { fontFamily: DISPLAY_FONT, fontSize: 15, fontWeight: '900', color: '#DC2626' },
  miniHpBar: {
    width: 78,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#E5E7EB',
    borderWidth: 1.5,
    borderColor: '#3E2F23',
    overflow: 'hidden',
    flexDirection: 'row',
  },
  miniHpFill: { width: '58%', height: '100%', backgroundColor: '#EF4444' },
  miniHpHealGain: { width: '20%', height: '100%', backgroundColor: '#10B981' },
  shuffleWrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  miniCardTiny: {
    width: 18,
    height: 26,
    borderRadius: 4,
    backgroundColor: '#F9F4E8',
    borderWidth: 1.25,
    borderColor: '#93C5FD',
  },
  tentacleSlot: {
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: '#EDE9FE',
    borderWidth: 1.5,
    borderColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Stage pills
  stagePillCrimson: { backgroundColor: '#B91C1C', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1.5 },
  stagePillDark: { backgroundColor: '#3E2F23', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1.5 },
  stagePillPurple: { backgroundColor: '#6D28D9', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1.5 },
  stagePillMint: { backgroundColor: '#0F766E', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1.5 },
  stagePillSky: { backgroundColor: '#1E4A7A', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1.5 },
  stagePillGold: {
    backgroundColor: PAPER.gold,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  stagePillRose: {
    backgroundColor: '#FFF1F2',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#FDA4AF',
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  stagePillRoseText: { fontFamily: DISPLAY_FONT, fontSize: 8.5, fontWeight: '900', color: '#9F1239', letterSpacing: 0.3 },
  stagePillLightText: { fontFamily: DISPLAY_FONT, fontSize: 8.5, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.4 },
  stagePillInkText: { fontFamily: DISPLAY_FONT, fontSize: 8.5, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.3 },
  bigMetricNumber: { fontFamily: DISPLAY_FONT, fontSize: 26, fontWeight: '900', color: '#1B6640', lineHeight: 28, fontVariant: ['tabular-nums'] },
  bigMetricSub: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 1, color: '#276A47' },

  // Right text column
  textCol: { flex: 1, minWidth: 0, gap: 4 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  newPill: {
    backgroundColor: PAPER.gold,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    flexShrink: 0,
  },
  newPillText: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.4 },
  headline: { flex: 1, minWidth: 0, fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.ink },
  sentence: { fontFamily: BODY_FONT, fontWeight: '700', color: PAPER.inkMuted },
  actionsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  moreLink: { paddingVertical: 2 },
  moreLinkText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.teal },
});

export default BriefVisualCard;
