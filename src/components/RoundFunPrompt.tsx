/**
 * Thumbs up / thumbs down round enjoyment widget + 1-tap contextual reason tags.
 * Merges directly into the staged `fight_ended` event while the player reviews results,
 * or updates historical battle records from Camp -> History.
 */
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { PaperSurface, WashiTape } from '@/components/papercraft';
import { PopIn } from '@/adventure/components/ui';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { sfx } from '@/audio';
import { COLORS, PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, SPRING, STAGGER, STAYS, staggerDelay } from '@/utils/motion';
import { triggerHaptic } from '@/utils/haptics';
import {
  NEGATIVE_FUN_TAGS,
  POSITIVE_FUN_TAGS,
  type FunRating,
  type FunTag,
} from '@/analytics/fightEvent';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const INK = COLORS.slateCharcoal;
const POSITIVE_IDS = new Set<FunTag>(POSITIVE_FUN_TAGS.map(t => t.id));
const NEGATIVE_IDS = new Set<FunTag>(NEGATIVE_FUN_TAGS.map(t => t.id));

interface Props {
  rating: FunRating | null;
  tags?: readonly FunTag[];
  onChange: (rating: FunRating | null, tags: FunTag[]) => void;
  compact?: boolean;
  title?: string;
  testIDPrefix?: string;
}

const FunThumbButton: React.FC<{
  testID: string;
  accessibilityLabel: string;
  selected: boolean;
  compact: boolean;
  activeStyle: object;
  icon: IconName;
  label: string;
  onPress: () => void;
}> = ({ testID, accessibilityLabel, selected, compact, activeStyle, icon, label, onPress }) => {
  const reduced = useReducedMotion();
  const pressed = useSharedValue(0);
  useEffect(() => () => cancelAnimation(pressed), [pressed]);
  const animStyle = useAnimatedStyle(() =>
    reduced
      ? { opacity: 1 - pressed.value * (1 - BTN_PRESS.reducedOpacity) }
      : {
          transform: [
            { translateY: pressed.value * BTN_PRESS.smallTranslateY },
            { scale: 1 - pressed.value * (1 - BTN_PRESS.scale) },
          ],
        }
  );
  return (
    <AnimatedPressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      onPress={onPress}
      onPressIn={() => {
        pressed.value = withTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...(reduced ? STAYS : {}) });
      }}
      onPressOut={() => {
        pressed.value = reduced
          ? withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS })
          : withSpring(0, SPRING.snappy);
      }}
      style={[
        st.thumbBtn,
        compact && st.thumbBtnCompact,
        selected && activeStyle,
        animStyle,
      ]}
    >
      <View
        pointerEvents="none"
        style={[
          st.thumbTopRim,
          { backgroundColor: selected ? PAPER_RIM.dark : PAPER_RIM.light },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          st.thumbStitch,
          { borderColor: selected ? PAPER.stitchLight : PAPER.stitchDark },
        ]}
      />
      <Icon
        name={icon}
        size={compact ? 18 : 20}
        color={selected ? COLORS.canvasWhite : INK}
        noShadow
      />
      <Text style={[st.thumbLabel, selected && st.thumbLabelActive]}>{label}</Text>
    </AnimatedPressable>
  );
};

const RoundFunPrompt: React.FC<Props> = ({
  rating,
  tags = [],
  onChange,
  compact = false,
  title = 'Was that round fun?',
  testIDPrefix = 'fun',
}) => {
  const handleVote = (next: FunRating) => {
    sfx('click');
    void triggerHaptic('light');
    if (rating === next) {
      onChange(null, []);
      return;
    }
    const allowed = next === 'up' ? POSITIVE_IDS : NEGATIVE_IDS;
    onChange(next, tags.filter(t => allowed.has(t)));
  };

  const handleTag = (tagId: FunTag) => {
    sfx('click');
    void triggerHaptic('light');
    const activeRating: FunRating = rating ?? (POSITIVE_IDS.has(tagId) ? 'up' : 'down');
    const exists = tags.includes(tagId);
    const nextTags = exists ? tags.filter(t => t !== tagId) : [...tags, tagId];
    onChange(activeRating, nextTags);
  };

  const availableTags = rating === 'up' ? POSITIVE_FUN_TAGS : rating === 'down' ? NEGATIVE_FUN_TAGS : [];

  return (
    <View style={st.host} testID={`${testIDPrefix}-prompt`}>
      <WashiTape variant="mint" angle={-2.5} width={54} height={14} style={st.tape} />
      <PaperSurface
        tone="cream"
        stitched
        stitchInset={4}
        radius={RADIUS.module}
        elevation="sm"
        foldedCorner="br"
        borderColor={PAPER.kraftDark}
        contentStyle={[st.box, compact && st.boxCompact]}
      >
        <View style={st.headerRow}>
          <Text style={[st.question, compact && st.questionCompact]}>{title}</Text>
          {rating !== null && (
            <PopIn key={rating} style={st.savedBadge}>
              <Text style={st.savedText} testID={`${testIDPrefix}-saved`}>Saved</Text>
            </PopIn>
          )}
        </View>

        <View style={st.thumbsRow}>
          <FunThumbButton
            testID={`${testIDPrefix}-up`}
            accessibilityLabel="Thumbs up: this round was fun"
            selected={rating === 'up'}
            compact={compact}
            activeStyle={st.thumbUpActive}
            icon="delapouite/thumb-up"
            label="Fun"
            onPress={() => handleVote('up')}
          />

          <FunThumbButton
            testID={`${testIDPrefix}-down`}
            accessibilityLabel="Thumbs down: this round was not fun"
            selected={rating === 'down'}
            compact={compact}
            activeStyle={st.thumbDownActive}
            icon="delapouite/thumb-down"
            label="Not fun"
            onPress={() => handleVote('down')}
          />
        </View>

        {availableTags.length > 0 && (
          <View style={st.tagsWrap} testID={`${testIDPrefix}-tags`}>
            {availableTags.map((tag, idx) => {
              const selected = tags.includes(tag.id);
              return (
                <PopIn key={`${rating}-${tag.id}`} delay={staggerDelay(idx, availableTags.length, STAGGER.card)}>
                  <TouchableOpacity
                    testID={`${testIDPrefix}-tag-${tag.id}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    activeOpacity={0.8}
                    onPress={() => handleTag(tag.id)}
                    style={[
                      st.tagChip,
                      compact && st.tagChipCompact,
                      selected && (rating === 'up' ? st.tagChipUp : st.tagChipDown),
                    ]}
                  >
                    <Text style={[st.tagText, selected && st.tagTextActive]}>{tag.label}</Text>
                  </TouchableOpacity>
                </PopIn>
              );
            })}
          </View>
        )}
      </PaperSurface>
    </View>
  );
};

const st = StyleSheet.create({
  host: {
    position: 'relative',
    alignSelf: 'stretch',
    maxWidth: '100%',
    minWidth: 0,
    marginTop: 6,
  },
  tape: {
    position: 'absolute',
    top: -7,
    alignSelf: 'center',
    zIndex: 10,
  },
  box: {
    padding: 13,
    gap: 10,
  },
  boxCompact: {
    padding: 10,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  question: {
    fontFamily: DISPLAY_FONT,
    fontSize: 13.5,
    fontWeight: '900',
    color: INK,
    letterSpacing: 0.3,
    flexShrink: 1,
  },
  questionCompact: {
    fontSize: 12.5,
  },
  savedBadge: {
    backgroundColor: PAPER.gold,
    borderRadius: 6,
    borderWidth: 1.25,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  savedText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: INK,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  thumbsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  thumbBtn: {
    position: 'relative',
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: PAPER.stickerWhite,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 4,
    borderColor: PAPER.kraftRim,
    borderBottomColor: PAPER.kraftDark,
    paddingHorizontal: 12,
    paddingVertical: 8,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  thumbTopRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
  },
  thumbStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 7,
    borderWidth: 1.1,
    borderStyle: 'dashed',
  },
  thumbBtnCompact: {
    minHeight: 44,
    paddingVertical: 6,
  },
  thumbUpActive: {
    backgroundColor: PAPER.teal,
    borderColor: PAPER.tealDark,
    borderBottomColor: '#113A34',
  },
  thumbDownActive: {
    backgroundColor: '#C24E1A',
    borderColor: '#8E350E',
    borderBottomColor: '#692508',
  },
  thumbLabel: {
    fontFamily: DISPLAY_FONT,
    fontSize: 14,
    fontWeight: '900',
    color: INK,
  },
  thumbLabelActive: {
    color: COLORS.canvasWhite,
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    maxWidth: '100%',
    minWidth: 0,
  },
  tagChip: {
    minHeight: 34,
    maxWidth: '100%',
    justifyContent: 'center',
    backgroundColor: PAPER.stickerWhite,
    borderRadius: 8,
    borderWidth: 1.25,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftDark,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  tagChipCompact: {
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  tagChipUp: {
    backgroundColor: '#D7EFEA',
    borderColor: PAPER.teal,
  },
  tagChipDown: {
    backgroundColor: '#FCE5D4',
    borderColor: '#C24E1A',
  },
  tagText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: INK,
    flexShrink: 1,
  },
  tagTextActive: {
    color: PAPER.ink,
  },
});

export default RoundFunPrompt;
