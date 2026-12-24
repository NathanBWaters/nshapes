/** Cross-platform Papercraft typography tokens and non-blocking Web Google Fonts loader. */
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

export const DISPLAY_FONT: string =
  Platform.select({
    ios: 'AvenirNext-Heavy',
    android: 'sans-serif-black',
    web: "'Fredoka', 'Nunito', 'Plus Jakarta Sans', system-ui, sans-serif",
    default: 'sans-serif',
  }) ?? 'sans-serif';

export const BODY_FONT: string =
  Platform.select({
    ios: 'System',
    android: 'sans-serif',
    web: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    default: 'sans-serif',
  }) ?? 'sans-serif';

export const MONO_FONT: string =
  Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    web: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    default: 'monospace',
  }) ?? 'monospace';

const WEB_FONT_STYLESHEET_ID = 'trioevo-storybook-fonts';
const WEB_FONT_URL =
  'https://fonts.googleapis.com/css2?family=Fredoka:wght@600;700&family=Inter:wght@400;600;700;800&family=JetBrains+Mono:wght@700;800&family=Nunito:wght@700;800;900&family=Plus+Jakarta+Sans:wght@800&display=swap';

export function ensureWebFontsLoaded(): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return true;
  try {
    if (!document.getElementById(WEB_FONT_STYLESHEET_ID)) {
      const link = document.createElement('link');
      link.id = WEB_FONT_STYLESHEET_ID;
      link.rel = 'stylesheet';
      link.href = WEB_FONT_URL;
      document.head?.appendChild(link);
    }
  } catch { /* ignore */ }
  return true;
}

export function useAppFonts(): { loaded: boolean } {
  const [loaded, setLoaded] = useState(true);
  useEffect(() => {
    ensureWebFontsLoaded();
    setLoaded(true);
  }, []);
  return { loaded };
}
