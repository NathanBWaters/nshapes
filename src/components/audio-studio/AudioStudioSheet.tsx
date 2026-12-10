/**
 * Full-screen Storybook modal wrapper launching the Audio Studio & Mixer from Settings.
 */
import React, { useContext, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { COLORS } from '@/utils/colors';
import { LazyModalBoundary } from '@/utils/lazySplit';
import { LazyAudioStudio } from '@/utils/lazyRegistry';
import { MotionModal } from '../MotionModal';
import { useModalMotion } from '../ScreenTransition';
import type { StudioTabId } from './AudioStudio';

export interface AudioStudioSheetProps {
  visible: boolean;
  onClose: () => void;
  initialTab?: StudioTabId;
}

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

export const AudioStudioSheet: React.FC<AudioStudioSheetProps> = ({
  visible,
  onClose,
  initialTab = 'mixer',
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const [mounted, setMounted] = useState(visible);
  useEffect(() => {
    if (visible && !mounted) setMounted(true);
  }, [visible, mounted]);

  useKeyboardNav({
    enabled: visible,
    priority: KEY_PRIORITY.OVERLAY,
    onCancel: onClose,
  });

  const { rendered, closing, backdropStyle, panelStyle } = useModalMotion(visible, {
    travelY: 28,
    sheet: true,
  });

  if (!mounted && !visible) return null;
  if (!rendered) return null;

  return (
    <MotionModal
      visible={rendered}
      interactive={!closing}
      transparent
      onRequestClose={onClose}
    >
      <View
        style={[
          st.overlay,
          {
            paddingTop: Math.max(8, insets.top + 6),
            paddingBottom: Math.max(8, insets.bottom + 6),
            paddingLeft: Math.max(8, insets.left),
            paddingRight: Math.max(8, insets.right),
          },
        ]}
        testID="audio-studio-sheet"
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, st.backdrop, backdropStyle]}
        />
        <Animated.View style={[st.panel, panelStyle]}>
          <LazyModalBoundary>
            <LazyAudioStudio standalone={false} initialTab={initialTab} onClose={onClose} />
          </LazyModalBoundary>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 8,
  },
  backdrop: {
    backgroundColor: 'rgba(18, 18, 18, 0.7)',
  },
  panel: {
    width: '100%',
    maxWidth: 980,
    height: '94%',
    borderRadius: 16,
    borderWidth: 2.5,
    borderBottomWidth: 5,
    borderColor: COLORS.slateCharcoal,
    backgroundColor: COLORS.paperBeige,
    overflow: 'hidden',
  },
});

export default AudioStudioSheet;
