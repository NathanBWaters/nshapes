/** You have no hearts left, but your friends play on: one line over the board, and a button to cheer them on. */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { StitchedButton } from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { INK } from '@/components/ui';
import { PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';

export interface CoopCageOverlayProps {
  visible: boolean;
  /** One friend by name, or "your friends". */
  friends: string;
  many: boolean;
  /** Left out where chat is turned off. */
  onCheer?: (words: string) => void;
}

const CHEERS = ['Go, go, go!', 'You can do it!', 'Almost there!', 'Nice Match!'] as const;
const SAID_MS = 1200;

export const CoopCageOverlay: React.FC<CoopCageOverlayProps> = ({ visible, friends, many, onCheer }) => {
  const textScale = useTextScale();
  const modal = useModalMotion(visible, { travelY: 16 });
  const [cheers, setCheers] = useState(0);
  const [said, setSaid] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  if (!modal.rendered) return null;
  const cheer = () => {
    if (modal.closing) return;
    const words = CHEERS[cheers % CHEERS.length];
    setCheers(n => n + 1);
    setSaid(words);
    onCheer?.(words);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(null), SAID_MS);
  };
  return (
    <Animated.View testID="coop-cage-overlay" pointerEvents={modal.closing ? 'none' : 'auto'} style={[s.over, modal.backdropStyle]} accessibilityViewIsModal>
      <Animated.View style={[s.page, PAPER_SHADOW.lg, modal.panelStyle]}>
        <Icon name="lorc/broken-heart" size={44} noShadow />
        <Text style={[s.title, { fontSize: scaleText(22, textScale) }]} accessibilityRole="header">You are out of hearts</Text>
        <Text testID="coop-cage-status-text" style={[s.line, { fontSize: scaleText(16, textScale) }]}>{friends} can still win! Then you are back.</Text>
        {onCheer && <View style={s.button}><StitchedButton testID="coop-cage-cheer-btn" variant="gold" size="lg" fullWidth icon="delapouite/party-popper" label={said ?? (many ? 'Cheer them on!' : `Cheer ${friends} on!`)} onPress={cheer} /></View>}
      </Animated.View>
    </Animated.View>
  );
};

const s = StyleSheet.create({
  over: { ...StyleSheet.absoluteFillObject, zIndex: 90, alignItems: 'center', justifyContent: 'center', padding: 14, borderRadius: 12, backgroundColor: 'rgba(38, 26, 16, 0.55)' },
  page: { width: '100%', maxWidth: 340, alignItems: 'center', gap: 8, padding: 16, borderRadius: 24, backgroundColor: '#FFF8EA', borderWidth: 2, borderBottomWidth: 5, borderColor: '#C9A877' },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  line: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744', textAlign: 'center' },
  button: { alignSelf: 'stretch', marginTop: 4 },
});
