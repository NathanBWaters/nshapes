/**
 * Shared typed Web-only style & hover helpers to avoid ad-hoc `as any` casts
 * and `@ts-ignore` comments across cross-platform Pressables.
 */
import { Platform, type StyleProp, type ViewStyle } from 'react-native';

export const WEB_POINTER: StyleProp<ViewStyle> =
  Platform.OS === 'web' ? ({ cursor: 'pointer' } as unknown as ViewStyle) : undefined;

export const webHoverProps = (
  onHoverIn?: () => void,
  onHoverOut?: () => void
): object => (Platform.OS === 'web' ? { onHoverIn, onHoverOut } : {});
