/** One question on a page of its own: a gold answer that keeps things as they are, and a quiet one that does it. */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { MotionModal } from '@/components/MotionModal';
import { StitchedButton } from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { INK } from '@/components/ui';
import { PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';

export interface LabQuestion { title: string; line?: string; stay: string; go: string; onGo: () => void }

export const LabAsk: React.FC<{ question: LabQuestion | null; onClose: () => void; testID?: string }> = ({ question, onClose, testID = 'lab-ask' }) => {
  const { width } = useWindowDimensions();
  const textScale = useTextScale();
  const modal = useModalMotion(question !== null);
  /** Kept while the page leaves, so it does not go empty on its way out. */
  const [shown, setShown] = useState(question);
  if (question && shown !== question) setShown(question);
  if (!shown || !modal.rendered) return null;
  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} onRequestClose={onClose} accessibilityLabel={shown.title} testID={testID}>
      <View style={s.over} pointerEvents={modal.closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.dark, modal.backdropStyle]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={() => { if (!modal.closing) onClose(); }} accessibilityLabel={shown.stay} />
        <Animated.View style={[s.page, PAPER_SHADOW.lg, { width: Math.min(360, width - 28) }, modal.panelStyle]}>
          <Text style={[s.title, { fontSize: scaleText(22, textScale) }]} accessibilityRole="header">{shown.title}</Text>
          {shown.line ? <Text style={[s.line, { fontSize: scaleText(15.5, textScale) }]}>{shown.line}</Text> : null}
          <StitchedButton testID={`${testID}-stay`} variant="gold" size="lg" fullWidth label={shown.stay} onPress={() => { if (!modal.closing) onClose(); }} />
          <StitchedButton testID={`${testID}-go`} variant="cream" size="md" fullWidth label={shown.go} onPress={() => { if (modal.closing) return; onClose(); shown.onGo(); }} />
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const s = StyleSheet.create({
  over: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 14 },
  dark: { backgroundColor: 'rgba(38, 26, 16, 0.72)' },
  page: { padding: 18, gap: 12, borderRadius: 24, backgroundColor: '#FFF8EA', borderWidth: 2, borderBottomWidth: 5, borderColor: '#C9A877' },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  line: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744', textAlign: 'center' },
});
