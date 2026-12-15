/** Cross-platform Papercraft typography tokens and non-blocking Web Google Fonts loader. */
import { useEffect, useState } from 'react';
import { Platform, type TextStyle } from 'react-native';
import { WEB_TEXT_BALANCE, WEB_TEXT_PRETTY } from './webStyle';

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

export const FONT = { display: DISPLAY_FONT, body: BODY_FONT, mono: MONO_FONT } as const;

export type TextStyleToken = 'display' | 'h1' | 'h2' | 'h3' | 'body' | 'bodyStrong' | 'caption' | 'monoNum';

const BALANCE = (WEB_TEXT_BALANCE ?? {}) as TextStyle;
const PRETTY = (WEB_TEXT_PRETTY ?? {}) as TextStyle;

const heading = (fontSize: number, lineHeight: number, letterSpacing: number, fontWeight: TextStyle['fontWeight'] = '900'): TextStyle => ({
  fontFamily: DISPLAY_FONT, fontSize, fontWeight, lineHeight, letterSpacing, ...BALANCE,
});

export const TEXT_STYLE: Record<TextStyleToken, TextStyle> = {
  display: heading(44, 46, 1.5),
  h1: heading(32, 36, 0.8),
  h2: heading(22, 26, 0.6),
  h3: heading(17, 22, 0.4, '800'),
  body: { fontFamily: BODY_FONT, fontSize: 15, fontWeight: '500', lineHeight: 22, ...PRETTY },
  bodyStrong: { fontFamily: BODY_FONT, fontSize: 15, fontWeight: '700', lineHeight: 22, ...PRETTY },
  caption: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', lineHeight: 14 },
  monoNum: { fontFamily: MONO_FONT, fontWeight: '800', fontVariant: ['tabular-nums'] },
};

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
