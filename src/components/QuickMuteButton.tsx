/**
 * Compact visible 1-tap Quick-Mute icon button shared by MainMenu and LabTopRow.
 * Uses strictly registered `ICON_REGISTRY` icons (`delapouite/sound-on`, `lorc/cross-mark`)
 * and respects CrazyGames `SDK.game.settings.muteAudio` top-priority mute.
 */
import React, { memo, useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  isAudioEffectivelyMuted,
  isSdkAudioMuted,
  subscribeAudioMuteState,
  toggleQuickMute,
} from '@/audio';
import Icon from '@/components/Icon';
import { TactilePressable } from '@/components/ui';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { triggerHaptic } from '@/utils/haptics';
import { BTN_PRESS } from '@/utils/motion';

const HIT_SLOP = { top: 7, bottom: 7, left: 7, right: 7 } as const;

export interface QuickMuteButtonProps {
  testID?: string;
  /** Diameter / box size in px (defaults to 34 for compact HUD rows). */
  size?: number;
  /** Tight styling for narrow/slim fight top rows. */
  compact?: boolean;
}

export const QuickMuteButton: React.FC<QuickMuteButtonProps> = memo(function QuickMuteButton({
  testID = 'quick-mute-btn',
  size = 34,
  compact = false,
}) {
  const [muted, setMuted] = useState<boolean>(() =>
    typeof isAudioEffectivelyMuted === 'function' ? isAudioEffectivelyMuted() : false
  );
  const [sdkMuted, setSdkMuted] = useState<boolean>(() =>
    typeof isSdkAudioMuted === 'function' ? isSdkAudioMuted() : false
  );

  useEffect(() => {
    const sync = () => {
      if (typeof isAudioEffectivelyMuted === 'function') setMuted(isAudioEffectivelyMuted());
      if (typeof isSdkAudioMuted === 'function') setSdkMuted(isSdkAudioMuted());
    };
    sync();
    return typeof subscribeAudioMuteState === 'function' ? subscribeAudioMuteState(sync) : undefined;
  }, []);

  const handlePress = useCallback(() => {
    if (sdkMuted) return;
    triggerHaptic('light');
    if (typeof toggleQuickMute === 'function') {
      const nextMuted = toggleQuickMute();
      setMuted(nextMuted);
    }
  }, [sdkMuted]);

  const boxSize = compact ? Math.min(size, 30) : size;
  const iconSize = Math.round(boxSize * 0.56);

  return (
    <TactilePressable
      testID={testID}
      onPress={handlePress}
      disabled={sdkMuted}
      hitSlop={HIT_SLOP}
      pressScale={BTN_PRESS.scale}
      translateY={BTN_PRESS.smallTranslateY}
      accessibilityRole="button"
      accessibilityState={{ selected: muted, disabled: sdkMuted }}
      accessibilityLabel={
        sdkMuted
          ? 'Audio muted by platform'
          : muted
            ? 'Unmute audio'
            : 'Mute audio'
      }
      style={[
        s.btn,
        PAPER_SHADOW.sm,
        { width: boxSize, height: boxSize, borderRadius: Math.round(boxSize * 0.36) },
        muted && s.btnMuted,
        sdkMuted && s.btnLocked,
      ]}
    >
      <Icon
        name="delapouite/sound-on"
        size={iconSize}
        color={muted ? '#6B7280' : PAPER.ink}
        noShadow
      />
      {muted && (
        <View pointerEvents="none" style={s.muteBadge}>
          <Icon name="lorc/cross-mark" size={Math.max(10, Math.round(boxSize * 0.34))} color="#DC2626" noShadow />
        </View>
      )}
    </TactilePressable>
  );
});

const s = StyleSheet.create({
  btn: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 250, 238, 0.96)',
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#CBB89A',
    flexShrink: 0,
  },
  btnMuted: {
    backgroundColor: '#EDE6D8',
    borderColor: '#B5A58E',
  },
  btnLocked: {
    opacity: 0.72,
  },
  muteBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    backgroundColor: '#FFFDF7',
    borderRadius: 999,
    padding: 1,
    borderWidth: 1,
    borderColor: '#DC2626',
  },
});

export default QuickMuteButton;
