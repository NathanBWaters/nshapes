/**
 * Shared typed Web-only style & hover helpers to avoid ad-hoc `as any` casts
 * and `@ts-ignore` comments across cross-platform Pressables.
 */
import { Platform, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

export const WEB_POINTER: StyleProp<ViewStyle> =
  Platform.OS === 'web' ? ({ cursor: 'pointer' } as unknown as ViewStyle) : undefined;

export const WEB_TEXT_BALANCE: StyleProp<TextStyle> =
  Platform.OS === 'web' ? ({ textWrap: 'balance' } as unknown as TextStyle) : undefined;

export const WEB_TEXT_PRETTY: StyleProp<TextStyle> =
  Platform.OS === 'web' ? ({ textWrap: 'pretty' } as unknown as TextStyle) : undefined;

export const WEB_TAP_CLEAN: StyleProp<ViewStyle> =
  Platform.OS === 'web'
    ? ({ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' } as unknown as ViewStyle)
    : undefined;

/** Returns true only on web devices with hover capability and a fine pointer (mouse/trackpad). */
export function isFinePointerWeb(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  } catch {
    return false;
  }
}

export const webHoverProps = (
  onHoverIn?: () => void,
  onHoverOut?: () => void
): object => (Platform.OS === 'web' ? { onHoverIn, onHoverOut } : {});
