/**
 * Cross-platform clipboard copy helper (Web `navigator.clipboard` -> `expo-clipboard`).
 */
import * as Clipboard from 'expo-clipboard';
import { Platform } from 'react-native';

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    if (typeof Clipboard?.setStringAsync === 'function') {
      await Clipboard.setStringAsync(text);
      return true;
    }
  } catch {
    // Clipboard unavailable or permission denied
  }
  return false;
}
