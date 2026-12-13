/**
 * Inline `{evo}` Rich Text Renderer (`EvoRichText.tsx`).
 */
import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type TextStyle } from 'react-native';
import { EvoInlinePill, EVO_ACCENT_DARK, EVO_GOLD } from '@/components/EvoBadge';
import { MONO_FONT } from '@/utils/fonts';
import type { CharacterName } from '@/types';
import { EVO_TOKEN, formatEvoLiveValue, hasEvoToken, stripEvoTokensForA11y, type EvoScalingSpec } from '../data/evoScaling';
import { HIT_SLOP_4 } from './armoryHudShared';
import { useEvoCounterExplainer } from './EvoCounterExplainer';

export interface EvoRichTextProps {
  text: string;
  style?: StyleProp<TextStyle>;
  evoCounter?: number;
  evoScaling?: EvoScalingSpec;
  fighter?: CharacterName;
  compact?: boolean;
  numberOfLines?: number;
  testID?: string;
}

export const EvoRichText: React.FC<EvoRichTextProps> = ({
  text, style, evoCounter, evoScaling, fighter, compact = false, numberOfLines, testID,
}) => {
  const { openEvoExplainer } = useEvoCounterExplainer();
  const handleOpen = () => openEvoExplainer({ ...(fighter ? { fighter } : {}), ...(evoCounter !== undefined ? { evoCounter } : {}) });

  if (!hasEvoToken(text)) {
    return <Text style={style} numberOfLines={numberOfLines} testID={testID}>{text}</Text>;
  }

  const parts = text.split(EVO_TOKEN);
  const liveValue = evoCounter !== undefined && evoScaling ? formatEvoLiveValue(evoScaling, evoCounter) : null;

  return (
    <Text
      style={style}
      numberOfLines={numberOfLines}
      testID={testID}
      accessibilityLabel={liveValue ? `${stripEvoTokensForA11y(text)} (currently ${liveValue})` : stripEvoTokensForA11y(text)}
    >
      {parts.map((chunk, idx) => (
        <React.Fragment key={idx}>
          {chunk.length > 0 ? chunk : null}
          {idx < parts.length - 1 ? (
            <EvoInlinePill compact={compact} onPress={handleOpen} testID={idx === 0 && testID ? `${testID}-evo-pill` : undefined} />
          ) : null}
        </React.Fragment>
      ))}
      {liveValue !== null && (
        <>
          {' '}
          <TouchableOpacity
            onPress={handleOpen}
            activeOpacity={0.8}
            hitSlop={HIT_SLOP_4}
            accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
            accessibilityLabel={`Current EVO scaling value: ${liveValue}. Tap to learn more.`}
          >
            <View style={st.liveChip}>
              <Text style={st.liveChipText} allowFontScaling={false}>Now {liveValue}</Text>
            </View>
          </TouchableOpacity>
        </>
      )}
    </Text>
  );
};

const st = StyleSheet.create({
  liveChip: { backgroundColor: EVO_GOLD, borderWidth: 1, borderColor: EVO_ACCENT_DARK, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1, alignSelf: 'center' },
  liveChipText: { fontFamily: MONO_FONT, fontSize: 11, lineHeight: 13.5, fontWeight: '900', color: EVO_ACCENT_DARK },
});
