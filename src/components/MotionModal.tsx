/**
 * Interruptible animated modal host (Native + Jest implementation).
 */
import React from 'react';
import { Modal, StyleSheet, View } from 'react-native';

export interface MotionModalProps {
  visible: boolean; interactive: boolean; onRequestClose?: () => void;
  transparent?: boolean; statusBarTranslucent?: boolean; testID?: string; children: React.ReactNode;
}

export const MotionModal: React.FC<MotionModalProps> = ({
  visible, interactive, onRequestClose, transparent = true, statusBarTranslucent, testID, children,
}) => {
  if (!visible) return null;
  return (
    <Modal visible={visible} transparent={transparent} animationType="none"
      statusBarTranslucent={statusBarTranslucent ?? transparent}
      supportedOrientations={['portrait', 'landscape', 'landscape-left', 'landscape-right', 'portrait-upside-down']}
      onRequestClose={interactive ? onRequestClose : undefined} testID={testID}>
      <View style={st.fill} pointerEvents={interactive ? 'auto' : 'none'}
        accessibilityElementsHidden={!interactive} importantForAccessibility={interactive ? 'auto' : 'no-hide-descendants'}>
        {children}
      </View>
    </Modal>
  );
};

const st = StyleSheet.create({ fill: { flex: 1 } });
