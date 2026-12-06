/**
 * Cross-platform clipboard copy helper (Web `navigator.clipboard` -> `expo-clipboard`).
 */
import * as Clipboard from 'expo-clipboard';
import { Platform } from 'react-native';

export async function copyToClipboard(text: string): Promise<boolean> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to expo-clipboard fallback (e.g. non-HTTPS LAN / Safari focus restriction)
    }
  }
  if (typeof Clipboard?.setStringAsync === 'function') {
    try {
      await Clipboard.setStringAsync(text);
      return true;
    } catch {
      // Clipboard unavailable or permission denied
    }
  }
  return false;
}
