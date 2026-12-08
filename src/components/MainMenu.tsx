import React, { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Platform,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  Polygon,
  Rect,
  Stop,
  Svg,
} from 'react-native-svg';
import { COLORS, PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { WEB_POINTER, WEB_TEXT_BALANCE, WEB_TEXT_PRETTY } from '@/utils/webStyle';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { DISCORD_URL } from '@/utils/storeUrls';
import { triggerHaptic } from '@/utils/haptics';
import { playSound } from '@/utils/sounds';
import { band, isAudioAwaitingGesture, subscribeAudioUnlock, unlockAudio } from '@/audio';
import { useKeyboardActive } from '@/utils/keybindings';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { usePointerTilt } from '@/hooks/usePointerTilt';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import {
  ACCESSIBLE,
  BTN_PRESS,
  EASE,
  MS,
  OVERLAP,
  SCALE,
  SPRING,
  SPRITE_TX,
  STAYS,
  reducedMs,
} from '@/utils/motion';
import { LivingBreath } from '@/adventure/components/CompanionBubble';
import {
  CardboardShadowbox,
  PaperRibbon,
  PaperSticker,
  PaperTextureLayer,
  PaperTitle,
  WashiTape,
} from '@/components/papercraft';
import Icon, { IconName } from './Icon';
import { FighterAvatar } from './fighters';
import type { FighterReactionEvent } from '@/utils/fighterAnimations';
import { EnemyAvatar } from './enemies';
import { CHARACTERS } from '@/utils/gameDefinitions';
import { FreePlayDifficultyStorage, FreePlayRecordsStorage, LabsStorage } from '@/utils/freePlayStorage';
import { loadAdventureSave } from '@/adventure/save';
import { MAIN_LEVELS } from '@/adventure/data/levels';
import { getFrontierLevel, totalStars } from '@/adventure/progress';
import { levelFoe } from '@/adventure/data/foes';
import { formatBattleShort, formatVsFoe } from '@/adventure/battleLabels';
import { STORY_TAGLINE } from '@/adventure/data/story';
import { useSpotlightOptional } from '@/spotlight';
import { useWardrobe } from '@/context/WardrobeContext';
import { countEquippedCosmetics } from '@/rig/wardrobeStore';
import { loadSpireMeta, loadSpireRun } from '@/spire/save';
import { loadPrismMeta, loadPrismRun } from '@/prism/save';
import { version } from '../../package.json';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const UNIFIED_ELEVATOR_PITCH =
  'A card-matching game of shapes and colors!';

const START_HERE_QUIPS: readonly string[] = [
  'Psst—new here? My friends are literally in cages!',
  'Warm up here first—the scary mountain can wait!',
  'Zero homework, 100% shiny combos. Trust tiny paws!',
  'First time? Learn the ropes before the big climb!',
];

const GUIDE_WEB_PATH = '/guide';
const GUIDE_PUBLIC_URL = 'https://trioevo.com/guide';
const ABOUT_WEB_PATH = '/about';
const ABOUT_PUBLIC_URL = 'https://trioevo.com/about';
const SUPPORT_WEB_PATH = '/support';
const SUPPORT_PUBLIC_URL = 'https://trioevo.com/support';
const PRIVACY_WEB_PATH = '/privacy';
const PRIVACY_PUBLIC_URL = 'https://trioevo.com/privacy';

/** Resolve a static site page URL for Web and native builds. */
const resolveStaticSiteUrl = (
  webPath: string,
  publicUrl: string,
  pathname?: string
): string => {
  if (Platform.OS !== 'web') return publicUrl;
  const path =
    pathname ??
    (typeof window !== 'undefined' && window.location ? window.location.pathname : '');
  if (path === '/nshapes' || path.startsWith('/nshapes/')) {
    return `/nshapes${webPath}/`;
  }
  return webPath;
};

/** Resolve Guide URL for Web and native builds (no `/dojo` in URLs). */
export const resolveDojoUrl = (pathname?: string): string =>
  resolveStaticSiteUrl(GUIDE_WEB_PATH, GUIDE_PUBLIC_URL, pathname);
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

const TITLE_SEGMENTS = [
  { text: 'TRIO', color: '#2A3746' },
  { text: 'EVO', color: '#DF5A18' },
] as const;

const isRenderableSvg = (comp: unknown): boolean =>
  typeof comp === 'function' ||
  typeof comp === 'string' ||
  (typeof comp === 'object' && comp !== null && '$$typeof' in comp);

const HAS_SVG_CORE =
  isRenderableSvg(Svg) &&
  isRenderableSvg(Path) &&
  isRenderableSvg(Polygon) &&
  isRenderableSvg(Circle) &&
  isRenderableSvg(Rect) &&
  isRenderableSvg(Line) &&
  isRenderableSvg(G) &&
  isRenderableSvg(Ellipse);
const HAS_SVG_GRADIENT =
  HAS_SVG_CORE &&
  isRenderableSvg(Defs) &&
  isRenderableSvg(LinearGradient) &&
  isRenderableSvg(Stop);

interface MainMenuProps {
  onSelectAdventure: () => void;
  onSelectSpire?: () => void;
  onSelectPrism?: () => void;
  /** When true (e.g. `?labs=1` or Labs opt-in), shows experimental Prism Deck entry */
  showPrismLabs?: boolean;
  onSelectFreeplay: () => void;
  onSelectOptions: () => void;
  onSelectLeaderboard?: () => void;
}

/**
 * Full-bleed cut-paper sky clouds, layered pine trees, stitched sage hills,
 * and white paper daisies rising behind the logo & Hero Shadowbox (zero frame loops).
 */
const HomePaperScenery: React.FC = React.memo(function HomePaperScenery() {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!HAS_SVG_CORE) return null;

  const renderDaisy = (cx: number, cy: number, r: number) => (
    <G key={`d-${cx}-${cy}`}>
      <Circle cx={cx} cy={cy + 2} r={r * 1.45} fill={PAPER.ink} fillOpacity={0.12} />
      {[0, 60, 120, 180, 240, 300].map(deg => {
        const rad = (deg * Math.PI) / 180;
        const px = cx + Math.cos(rad) * r * 0.92;
        const py = cy + Math.sin(rad) * r * 0.92;
        return (
          <Circle
            key={deg}
            cx={px}
            cy={py}
            r={r * 0.56}
            fill={PAPER.stickerWhite}
            stroke="#DDD2BC"
            strokeWidth={0.6}
          />
        );
      })}
      <Circle cx={cx} cy={cy} r={r * 0.52} fill={PAPER.gold} stroke={PAPER.goldDark} strokeWidth={0.6} />
    </G>
  );

  const renderPine = (cx: number, baseY: number, scale: number, shade: 'dark' | 'mid' | 'light') => {
    const c1 = shade === 'dark' ? '#497446' : shade === 'mid' ? '#588753' : '#6D9C63';
    const c2 = shade === 'dark' ? '#568552' : shade === 'mid' ? '#679860' : '#7DAD72';
    const c3 = shade === 'dark' ? '#669861' : shade === 'mid' ? '#79AA70' : '#8FBE82';
    return (
      <G key={`p-${cx}-${baseY}`} transform={`translate(${cx}, ${baseY}) scale(${scale})`}>
        {/* Ground cast shadow */}
        <Ellipse cx={2} cy={4} rx={20} ry={4.5} fill={PAPER.ink} fillOpacity={0.18} />
        {/* Kraft trunk */}
        <Rect x={-4.5} y={-14} width={9} height={17} rx={2} fill="#7B5538" stroke="#533722" strokeWidth={1.1} />
        {/* 3 layered cut-paper pine tiers */}
        <Polygon points="0,-38 -22,-11 22,-11" fill={PAPER.ink} fillOpacity={0.14} transform="translate(2, 3)" />
        <Polygon points="0,-40 -22,-12 22,-12" fill={c1} stroke="#3D613B" strokeWidth={1} strokeLinejoin="round" />
        <Polygon points="0,-58 -17,-30 17,-30" fill={PAPER.ink} fillOpacity={0.13} transform="translate(1.5, 2.5)" />
        <Polygon points="0,-59 -17,-31 17,-31" fill={c2} stroke="#497346" strokeWidth={1} strokeLinejoin="round" />
        <Polygon points="0,-74 -12,-50 12,-50" fill={PAPER.ink} fillOpacity={0.12} transform="translate(1.2, 2)" />
        <Polygon points="0,-75 -12,-51 12,-51" fill={c3} stroke="#578453" strokeWidth={1} strokeLinejoin="round" />
        {/* Crisp left highlight bevel */}
        <Line x1={-1} y1={-72} x2={-10} y2={-53} stroke="#DCECD0" strokeOpacity={0.55} strokeWidth={1.2} strokeLinecap="round" />
      </G>
    );
  };

  return (
    <View pointerEvents="none" style={styles.sceneryBackdrop}>
      <Svg width="100%" height={410} viewBox="0 0 400 410" preserveAspectRatio="xMidYMin slice">
        {HAS_SVG_GRADIENT && (
          <Defs>
            <LinearGradient id={`hm-fade-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={PAPER.creamDeep} stopOpacity="0" />
              <Stop offset="0.58" stopColor={PAPER.creamDeep} stopOpacity="0" />
              <Stop offset="0.88" stopColor={PAPER.creamDeep} stopOpacity="0.82" />
              <Stop offset="1" stopColor={PAPER.creamDeep} stopOpacity="1" />
            </LinearGradient>
          </Defs>
        )}

        {/* Floating cut-paper clouds with soft drop shadows */}
        <G>
          {/* Upper-right cloud near Style tile */}
          <Path
            d="M 244 80 C 244 71, 255 68, 261 72 C 266 61, 284 61, 288 72 C 296 70, 304 75, 303 82 Z"
            fill={PAPER.ink}
            fillOpacity={0.11}
            transform="translate(1.5, 3)"
          />
          <Path
            d="M 244 80 C 244 71, 255 68, 261 72 C 266 61, 284 61, 288 72 C 296 70, 304 75, 303 82 Z"
            fill={PAPER.stickerWhite}
            stroke="#E4D9C4"
            strokeWidth={1}
          />
          {/* Small center-left cloud above logo */}
          <Path
            d="M 114 96 C 114 88, 124 85, 130 89 C 136 79, 154 79, 159 89 C 166 88, 172 93, 170 98 Z"
            fill={PAPER.ink}
            fillOpacity={0.11}
            transform="translate(1.5, 3)"
          />
          <Path
            d="M 114 96 C 114 88, 124 85, 130 89 C 136 79, 154 79, 159 89 C 166 88, 172 93, 170 98 Z"
            fill={PAPER.stickerWhite}
            stroke="#E4D9C4"
            strokeWidth={1}
          />
          {/* Left edge cloud */}
          <Path
            d="M -6 142 C -6 126, 12 120, 24 128 C 32 114, 52 118, 56 131 C 66 130, 74 136, 72 145 L -6 145 Z"
            fill={PAPER.ink}
            fillOpacity={0.1}
            transform="translate(1.5, 3)"
          />
          <Path
            d="M -6 142 C -6 126, 12 120, 24 128 C 32 114, 52 118, 56 131 C 66 130, 74 136, 72 145 L -6 145 Z"
            fill={PAPER.stickerWhite}
            stroke="#E4D9C4"
            strokeWidth={1}
          />
          {/* Right edge cloud */}
          <Path
            d="M 342 152 C 342 142, 353 139, 360 143 C 367 132, 386 132, 393 142 C 400 142, 408 148, 408 156 L 342 156 Z"
            fill={PAPER.ink}
            fillOpacity={0.1}
            transform="translate(1.5, 3)"
          />
          <Path
            d="M 342 152 C 342 142, 353 139, 360 143 C 367 132, 386 132, 393 142 C 400 142, 408 148, 408 156 L 342 156 Z"
            fill={PAPER.stickerWhite}
            stroke="#E4D9C4"
            strokeWidth={1}
          />
        </G>

        {/* Distant muted sage-cream paper mountain hills */}
        <Path
          d="M -10 218 Q 78 176 168 208 Q 266 172 410 206 L 410 390 L -10 390 Z"
          fill="#D3DFC8"
          fillOpacity={0.78}
        />

        {/* Back pine cluster flanking left & right */}
        {renderPine(46, 224, 0.72, 'light')}
        {renderPine(22, 228, 0.92, 'dark')}
        {renderPine(358, 224, 0.78, 'mid')}
        {renderPine(386, 232, 0.95, 'dark')}

        {/* Mid sage-green rolling paper hill with drop shadow & dashed stitched crest */}
        <Path
          d="M -10 232 Q 112 204 214 236 Q 312 204 410 230 L 410 400 L -10 400 Z"
          fill={PAPER.ink}
          fillOpacity={0.12}
          transform="translate(0, -3)"
        />
        <Path
          d="M -10 234 Q 112 206 214 238 Q 312 206 410 232 L 410 400 L -10 400 Z"
          fill="#ABC396"
        />
        <Path
          d="M -4 240 Q 112 212 214 244 Q 312 212 406 238"
          fill="none"
          stroke="#EAF2DE"
          strokeOpacity={0.72}
          strokeWidth={1.3}
          strokeDasharray="4.5 3.5"
        />

        {/* Foreground darker sage-meadow cut-paper ridge */}
        <Path
          d="M -10 264 Q 96 230 202 272 Q 304 232 410 262 L 410 410 L -10 410 Z"
          fill={PAPER.ink}
          fillOpacity={0.14}
          transform="translate(0, -3)"
        />
        <Path
          d="M -10 266 Q 96 232 202 274 Q 304 234 410 264 L 410 410 L -10 410 Z"
          fill="#92B07A"
        />
        <Path
          d="M -4 272 Q 96 239 202 280 Q 304 240 406 270"
          fill="none"
          stroke="#DCE9CB"
          strokeOpacity={0.74}
          strokeWidth={1.3}
          strokeDasharray="4.5 3.5"
        />

        {/* Cut-paper bushes & white meadow daisies */}
        <Path
          d="M 10 260 C 12 248, 26 246, 32 252 C 38 242, 54 244, 58 254 C 66 254, 70 260, 68 264 L 10 264 Z"
          fill="#73955E"
        />
        <Path
          d="M 332 260 C 334 250, 346 246, 354 252 C 362 242, 378 245, 382 254 C 390 254, 396 260, 394 264 L 332 264 Z"
          fill="#73955E"
        />
        {renderDaisy(42, 268, 6.2)}
        {renderDaisy(70, 276, 4.8)}
        {renderDaisy(98, 256, 3.6)}
        {renderDaisy(346, 272, 5.8)}
        {renderDaisy(292, 252, 3.8)}

        {/* Tiny cut-paper grass tufts */}
        <Path
          d="M 134 270 L 138 262 L 141 270 M 142 270 L 146 264 L 148 270"
          fill="none"
          stroke="#5B7D48"
          strokeWidth={1.7}
          strokeLinecap="round"
        />
        <Path
          d="M 266 266 L 270 258 L 273 266 M 274 266 L 278 260 L 280 266"
          fill="none"
          stroke="#5B7D48"
          strokeWidth={1.7}
          strokeLinecap="round"
        />

        {/* Soft fade into warm cream paper behind lower half of Hero shadowbox */}
        {HAS_SVG_GRADIENT && (
          <Rect x="0" y="0" width="400" height="410" fill={`url(#hm-fade-${uid})`} />
        )}
      </Svg>
    </View>
  );
});

/** Cut-paper gold stars & confetti scraps orbiting the extruded TRIOEVO logo. */
const LogoSparkles: React.FC = React.memo(function LogoSparkles() {
  if (!HAS_SVG_CORE) return null;
  return (
    <View pointerEvents="none" style={styles.logoSparklesLayer}>
      <Svg width="100%" height={84} viewBox="0 0 340 84" preserveAspectRatio="xMidYMid meet">
        {/* Left 4-point gold sparkle + confetti */}
        <Polygon
          points="32,42 36,52 46,56 36,60 32,70 28,60 18,56 28,52"
          fill={PAPER.gold}
          stroke={PAPER.goldDark}
          strokeWidth={0.9}
        />
        <Rect x={21} y={36} width={11} height={4} rx={2} fill={PAPER.goldLight} transform="rotate(18 26 38)" />
        <Rect x={42} y={20} width={8} height={5} rx={1.2} fill="#88B685" transform="rotate(-24 46 22)" />
        <Rect x={14} y={48} width={6} height={4} rx={1} fill="#88C0CE" transform="rotate(32 17 50)" />
        <Rect x={39} y={67} width={9} height={3.5} rx={1.5} fill="#E08B67" transform="rotate(-40 43 68)" />

        {/* Right cut-paper gold 5-point star + confetti */}
        <Polygon
          points="296,12 300,23 312,23 302,30 306,42 296,35 286,42 290,30 280,23 292,23"
          fill={PAPER.ink}
          fillOpacity={0.14}
          transform="translate(1.5, 2.5)"
        />
        <Polygon
          points="296,12 300,23 312,23 302,30 306,42 296,35 286,42 290,30 280,23 292,23"
          fill={PAPER.gold}
          stroke={PAPER.goldDark}
          strokeWidth={1}
          strokeLinejoin="round"
        />
        <Polygon
          points="262,18 264.5,24 270.5,26.5 264.5,29 262,35 259.5,29 253.5,26.5 259.5,24"
          fill={PAPER.gold}
        />
        <Polygon
          points="244,8 245.5,12 249.5,13.5 245.5,15 244,19 242.5,15 238.5,13.5 242.5,12"
          fill={PAPER.goldLight}
        />
        <Rect x={278} y={14} width={3.5} height={11} rx={1.5} fill={PAPER.goldDark} transform="rotate(14 280 19)" />
        <Rect x={315} y={17} width={8} height={4.5} rx={1.2} fill="#7CAEB8" transform="rotate(-28 319 19)" />
        <Rect x={300} y={53} width={6} height={6} rx={1.2} fill="#DF6E4B" transform="rotate(24 303 56)" />
        <Rect x={304} y={39} width={11} height={3.5} rx={1.5} fill={PAPER.goldDark} transform="rotate(-20 309 40)" />
      </Svg>
    </View>
  );
});

/** Miniature layered cut-paper meadow diorama inside the recessed Hero CardboardShadowbox. */
const HeroDioramaBackdrop: React.FC = React.memo(function HeroDioramaBackdrop() {
  if (!HAS_SVG_CORE) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
      <Svg width="100%" height="100%" viewBox="0 0 320 140" preserveAspectRatio="xMidYMax slice">
        {/* Warm recessed clouds */}
        <Path
          d="M 80 42 C 80 35, 90 32, 95 36 C 100 28, 116 28, 120 36 C 127 35, 132 40, 130 44 L 80 44 Z"
          fill="#F5EEE0"
          fillOpacity={0.92}
        />
        <Path
          d="M 184 34 C 184 28, 193 26, 198 29 C 202 22, 214 22, 218 29 C 224 28, 228 32, 227 36 L 184 36 Z"
          fill="#F5EEE0"
          fillOpacity={0.9}
        />
        <Path
          d="M 248 48 C 248 41, 258 38, 264 42 C 270 33, 286 33, 291 42 C 299 41, 305 46, 304 51 L 248 51 Z"
          fill="#F5EEE0"
          fillOpacity={0.9}
        />

        {/* Soft distant sage-beige hills inside box */}
        <Path
          d="M -6 104 Q 76 74 162 98 Q 248 72 326 98 L 326 144 L -6 144 Z"
          fill="#B7C4AE"
        />

        {/* Miniature cut-paper pine trees flanking left & right */}
        <G transform="translate(26, 108)">
          <Rect x={-3} y={-10} width={6} height={12} fill="#6F4C32" />
          <Polygon points="0,-32 -16,-8 16,-8" fill="#527B52" />
          <Polygon points="0,-46 -12,-22 12,-22" fill="#638F60" />
          <Polygon points="0,-58 -8,-36 8,-36" fill="#76A472" />
        </G>
        <G transform="translate(290, 108)">
          <Rect x={-3} y={-10} width={6} height={12} fill="#6F4C32" />
          <Polygon points="0,-30 -15,-8 15,-8" fill="#527B52" />
          <Polygon points="0,-44 -11,-22 11,-22" fill="#638F60" />
          <Polygon points="0,-55 -7.5,-35 7.5,-35" fill="#76A472" />
        </G>

        {/* Warm sandy kraft-meadow floor strip */}
        <Path
          d="M -6 112 Q 90 100 164 114 Q 246 102 326 112 L 326 144 L -6 144 Z"
          fill="#DFD0B1"
        />
        {/* Left & right sage cut-paper hill mounds + grass blades */}
        <Path
          d="M -6 122 Q 46 98 118 124 L 118 144 L -6 144 Z"
          fill="#8FAF7A"
        />
        <Path
          d="M 192 126 Q 254 96 326 120 L 326 144 L 192 144 Z"
          fill="#8FAF7A"
        />
        {/* Foreground cut-paper grass tufts */}
        <Polygon points="0,144 4,114 14,132 22,110 30,134 38,118 46,144" fill="#668955" />
        <Polygon points="266,144 274,118 282,134 292,108 302,132 312,112 322,144" fill="#668955" />
        <Path
          d="M 122 134 L 126 125 L 129 134 M 131 134 L 135 127 L 137 134"
          fill="none"
          stroke="#6A8C58"
          strokeWidth={1.8}
          strokeLinecap="round"
        />
        <Path
          d="M 186 128 L 190 120 L 193 128 M 195 128 L 199 122 L 201 128"
          fill="none"
          stroke="#6A8C58"
          strokeWidth={1.8}
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
});

/** Cel-shaded cut-paper crossed swords die-cut sticker between Hero & Foe. */
const CrossedSwordsSticker: React.FC = React.memo(function CrossedSwordsSticker() {
  if (!HAS_SVG_CORE) return null;
  return (
    <PaperSticker borderPx={3} showShadow>
      <Svg width={44} height={44} viewBox="0 0 48 48" pointerEvents="none">
        {/* Back sword (bottom-left to top-right) */}
        <G transform="rotate(45 24 24)">
          <Path
            d="M 21 5 L 24 1.5 L 27 5 L 27 31 L 21 31 Z"
            fill="#CBD5E1"
            stroke={PAPER.ink}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <Line x1={24} y1={5} x2={24} y2={29} stroke="#FFFFFF" strokeWidth={1.4} />
          <Rect x={16} y={30} width={16} height={4.5} rx={2} fill="#D7B26A" stroke={PAPER.ink} strokeWidth={1.8} />
          <Rect x={21.5} y={34.5} width={5} height={8} rx={1.5} fill="#8D5A36" stroke={PAPER.ink} strokeWidth={1.8} />
          <Circle cx={24} cy={43.5} r={2.8} fill="#E6B84C" stroke={PAPER.ink} strokeWidth={1.6} />
        </G>
        {/* Front sword (bottom-right to top-left) */}
        <G transform="rotate(-45 24 24)">
          <Path
            d="M 21 5 L 24 1.5 L 27 5 L 27 31 L 21 31 Z"
            fill="#E2E8F0"
            stroke={PAPER.ink}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <Line x1={24} y1={5} x2={24} y2={29} stroke="#FFFFFF" strokeWidth={1.5} />
          <Rect x={16} y={30} width={16} height={4.5} rx={2} fill="#E6B84C" stroke={PAPER.ink} strokeWidth={1.8} />
          <Rect x={21.5} y={34.5} width={5} height={8} rx={1.5} fill="#9C643C" stroke={PAPER.ink} strokeWidth={1.8} />
          <Circle cx={24} cy={43.5} r={2.8} fill="#F2C744" stroke={PAPER.ink} strokeWidth={1.6} />
        </G>
      </Svg>
    </PaperSticker>
  );
});

/** Die-cut circular Starfall Summit mountain & shooting-star paper sticker medallion. */
const SummitMedallion: React.FC = React.memo(function SummitMedallion() {
  if (!HAS_SVG_CORE) return null;
  return (
    <PaperSticker borderPx={2.5} showShadow>
      <Svg width={48} height={48} viewBox="0 0 52 52" pointerEvents="none">
        <Circle cx={26} cy={26} r={23} fill="#25364A" stroke={PAPER.stickerWhite} strokeWidth={2.6} />
        {/* Tiny night sky stars */}
        <Circle cx={15} cy={14} r={1.3} fill="#FBF6EA" />
        <Circle cx={23} cy={11} r={1.1} fill="#F9DF7B" />
        <Circle cx={12} cy={22} r={1} fill="#FBF6EA" fillOpacity={0.8} />
        {/* Layered cut-paper snowy peaks */}
        <Polygon points="8,41 21,19 34,41" fill="#8FB1BC" />
        <Polygon points="21,19 15,29 21,26 26,29" fill="#FBF8F1" />
        <Polygon points="20,43 32,23 44,43" fill="#6F94A2" />
        <Polygon points="32,23 27,31 32,29 37,31" fill="#FBF8F1" />
        {/* Curved circle mask edge */}
        <Circle cx={26} cy={26} r={22.4} fill="none" stroke={PAPER.stickerWhite} strokeWidth={2.4} />
        {/* Golden shooting star + tail */}
        <Path d="M 38 11 Q 44 8 48 6" stroke={PAPER.goldLight} strokeWidth={2.2} strokeLinecap="round" />
        <Path d="M 38 14 Q 44 12 49 11" stroke={PAPER.gold} strokeWidth={1.4} strokeLinecap="round" />
        <Polygon
          points="36,8 38.2,13 43.5,13 39.2,16.2 40.8,21.2 36,18 31.2,21.2 32.8,16.2 28.5,13 33.8,13"
          fill={PAPER.gold}
          stroke="#B57F15"
          strokeWidth={0.9}
          strokeLinejoin="round"
        />
      </Svg>
    </PaperSticker>
  );
});

/** Die-cut circular concentric bullseye target sticker for Free Play. */
const FreePlayTargetMedallion: React.FC = React.memo(function FreePlayTargetMedallion() {
  if (!HAS_SVG_CORE) return null;
  return (
    <PaperSticker borderPx={2.5} showShadow>
      <Svg width={46} height={46} viewBox="0 0 50 50" pointerEvents="none">
        <Circle cx={24} cy={26} r={19} fill={PAPER.creamDeep} stroke="#D5C5AA" strokeWidth={1.4} />
        <Circle cx={24} cy={26} r={15.5} fill="none" stroke="#2A3746" strokeWidth={3.6} />
        <Circle cx={24} cy={26} r={9.5} fill="none" stroke="#2A3746" strokeWidth={3.4} />
        <Circle cx={24} cy={26} r={4.2} fill="#2A3746" />
        {/* Crisp arrow piercing center */}
        <Line x1={25} y1={25} x2={41} y2={9} stroke="#2A3746" strokeWidth={3} strokeLinecap="round" />
        <Polygon points="37,9 44,5 41,12" fill="#2A3746" />
        <Polygon points="34,12 40,12 37,16" fill="#2A3746" />
        <Polygon points="38,8 38,14 34,11" fill="#2A3746" />
      </Svg>
    </PaperSticker>
  );
});

/** Tiny cut-paper 4-point sparkles accenting the right side of the Starfall Summit teal card. */
const SummitCardSparkles: React.FC = React.memo(function SummitCardSparkles() {
  if (!HAS_SVG_CORE) return null;
  return (
    <View pointerEvents="none" style={styles.summitSparkles}>
      <Svg width={20} height={40} viewBox="0 0 24 44">
        <Polygon
          points="13,4 15.5,10.5 22,13 15.5,15.5 13,22 10.5,15.5 4,13 10.5,10.5"
          fill={PAPER.goldLight}
          stroke={PAPER.goldDark}
          strokeWidth={0.6}
        />
        <Polygon
          points="18,27 19.6,30.8 23.4,32.4 19.6,34 18,37.8 16.4,34 12.6,32.4 16.4,30.8"
          fill={PAPER.gold}
        />
      </Svg>
    </View>
  );
});

function ModeCard({
  onPress,
  variant,
  icon,
  title,
  subtitle,
  badge,
  disabled = false,
  accessibilityLabel,
}: {
  onPress?: () => void;
  variant: 'spire' | 'prism' | 'freeplay';
  icon: IconName;
  title: string;
  subtitle: string;
  badge?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const reducedMotion = useReducedMotion();
  const pressedSV = useSharedValue(0);
  const pointerTilt = usePointerTilt({ maxDeg: 2.5, liftPx: 2, disabled });

  useEffect(() => () => cancelAnimation(pressedSV), [pressedSV]);

  const handlePressIn = useCallback(() => {
    if (disabled) return;
    pressedSV.value = withTiming(1, {
      duration: BTN_PRESS.pressInMs,
      easing: EASE.ui,
      ...(reducedMotion ? STAYS : {}),
    });
  }, [disabled, pressedSV, reducedMotion]);

  const handlePressOut = useCallback(() => {
    if (reducedMotion) {
      pressedSV.value = withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS });
    } else {
      pressedSV.value = withSpring(0, SPRING.snappy);
    }
  }, [pressedSV, reducedMotion]);

  const pressStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return {
        opacity: 1 - pressedSV.value * (1 - BTN_PRESS.reducedOpacity),
        transform: [{ translateY: 0 }, { scale: 1 }],
      };
    }
    return {
      transform: [
        { translateY: pressedSV.value * BTN_PRESS.translateY },
        { scale: 1 - pressedSV.value * (1 - BTN_PRESS.scale) },
      ],
    };
  });

  const handlePress = () => {
    if (disabled || !onPress) return;
    triggerHaptic('light');
    playSound('click');
    onPress();
  };

  const isDarkCard = variant === 'spire' || variant === 'prism';

  return (
    <Animated.View
      {...(pointerTilt.pointerHandlers as Record<string, unknown>)}
      style={pointerTilt.enabled ? pointerTilt.tiltStyle : undefined}
    >
      <AnimatedPressable
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        accessibilityLabel={accessibilityLabel ?? title}
        testID={`menu-${variant}`}
        style={[
          styles.modeCardOuter,
          isDarkCard ? styles.modeCardOuterFramed : styles.modeCardOuterCream,
          PAPER_SHADOW.md,
          !disabled && WEB_POINTER,
          pressStyle,
        ]}
      >
        {/* Preserved rim testID for backward compatibility */}
        <View
          pointerEvents="none"
          testID={`menu-${variant}-rim`}
          style={[
            styles.modeCardTopRim,
            { backgroundColor: isDarkCard ? PAPER_RIM.light : PAPER_RIM.light },
          ]}
        />

        <View
          style={[
            styles.modeCardInner,
            variant === 'spire'
              ? styles.spireInner
              : variant === 'prism'
                ? styles.prismInner
                : styles.freeplayInner,
          ]}
        >
          {/* Matte tactile paper grain overlay */}
          <PaperTextureLayer
            tone={isDarkCard ? 'felt' : 'cream'}
            opacity={isDarkCard ? 0.44 : 0.58}
          />

          {/* Subtle saddle-stitch inset on dark construction-paper cards */}
          {isDarkCard && (
            <View
              pointerEvents="none"
              style={[
                styles.modeCardStitch,
                { borderColor: variant === 'spire' ? 'rgba(255, 250, 238, 0.24)' : 'rgba(249, 223, 123, 0.26)' },
              ]}
            />
          )}

          {/* Left die-cut sticker medallion */}
          <View style={styles.modeMedallionSlot}>
            {variant === 'spire' ? (
              <SummitMedallion />
            ) : variant === 'freeplay' ? (
              <FreePlayTargetMedallion />
            ) : (
              <PaperSticker borderPx={2.5} showShadow>
                <View style={styles.prismMedallion}>
                  <Icon name={icon} size={22} color={PAPER.goldLight} noShadow />
                </View>
              </PaperSticker>
            )}
          </View>

          {/* Title + stitched patch + subtitle */}
          <View style={styles.buttonTextContainer}>
            <View style={styles.buttonTitleRow}>
              <Text
                style={[
                  styles.menuButtonText,
                  isDarkCard ? styles.menuButtonTextLight : styles.menuButtonTextDark,
                ]}
              >
                {title}
              </Text>
              {badge && (
                <View
                  style={[
                    styles.menuBadge,
                    variant === 'spire'
                      ? styles.spireBadgePatch
                      : variant === 'prism'
                        ? styles.prismBadgePatch
                        : styles.freeplayBadgePatch,
                  ]}
                >
                  <View pointerEvents="none" style={styles.menuBadgeStitch} />
                  <Text
                    style={[
                      styles.menuBadgeText,
                      variant === 'spire'
                        ? styles.spireBadgeText
                        : variant === 'prism'
                          ? styles.prismBadgeText
                          : styles.freeplayBadgeText,
                    ]}
                  >
                    {badge}
                  </Text>
                </View>
              )}
            </View>
            <Text
              style={[
                styles.menuButtonSubtext,
                WEB_TEXT_PRETTY,
                isDarkCard ? styles.menuButtonSubtextLight : styles.menuButtonSubtextDark,
              ]}
            >
              {subtitle}
            </Text>
          </View>

          {variant === 'spire' && <SummitCardSparkles />}
        </View>
      </AnimatedPressable>
    </Animated.View>
  );
}

const MainMenu: React.FC<MainMenuProps> = ({
  onSelectAdventure,
  onSelectSpire,
  onSelectPrism,
  showPrismLabs = false,
  onSelectFreeplay,
  onSelectOptions,
  onSelectLeaderboard,
}) => {
  const { width: winW } = useWindowDimensions();
  const isNarrow = winW < 365;
  const reducedMotion = useReducedMotion();
  const { openStyleStore, getLoadout } = useWardrobe();
  const heroTilt = usePointerTilt({ maxDeg: 2.5, liftPx: 2 });

  const adventureSave = useMemo(() => {
    try {
      return loadAdventureSave();
    } catch {
      return null;
    }
  }, []);

  const initialMascotIdx = useMemo(() => {
    const idx = adventureSave
      ? CHARACTERS.findIndex(c => c.name === adventureSave.selectedFighter)
      : -1;
    return idx >= 0 ? idx : 0;
  }, [adventureSave]);

  const [mascotIndex, setMascotIndex] = useState(initialMascotIdx);
  const [outgoingMascotIndex, setOutgoingMascotIndex] = useState<number | null>(null);
  const outgoingSwapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [heroPressed, setHeroPressed] = useState(false);
  const [awaitingAudioGesture, setAwaitingAudioGesture] = useState<boolean>(() =>
    typeof isAudioAwaitingGesture === 'function' ? isAudioAwaitingGesture() : false
  );
  const [mascotReaction, setMascotReaction] = useState<FighterReactionEvent | null>(() =>
    reducedMotion ? null : { type: 'entrance', id: 1 }
  );
  const reactionSeq = useRef(1);
  const keyboardActive = useKeyboardActive();

  // Choreographed mount entrance: title → hero card (primary hero) → subordinate shelf
  const titleO = useSharedValue(0);
  const titleY = useSharedValue(reducedMotion ? 0 : 10);
  const heroO = useSharedValue(0);
  const heroY = useSharedValue(reducedMotion ? 0 : 16);
  const heroEnterS = useSharedValue(reducedMotion ? 1 : 0.96);
  const shelfO = useSharedValue(0);
  const shelfY = useSharedValue(reducedMotion ? 0 : 10);

  // Tactile Hero CTA press & dual-layer mascot swap crossfade
  const heroPressSV = useSharedValue(0);
  const mascotSwapProgress = useSharedValue(1);
  const mascotLeanX = useSharedValue(0);
  const mascotRingS = useSharedValue(0.8);
  const mascotRingO = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      const dur = reducedMs(MS.quick);
      titleY.value = 0;
      heroY.value = 0;
      heroEnterS.value = 1;
      shelfY.value = 0;
      titleO.value = withTiming(1, { duration: dur, easing: EASE.ui, ...STAYS });
      heroO.value = withDelay(OVERLAP.primaryMs, withTiming(1, { duration: dur, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
      shelfO.value = withDelay(OVERLAP.secondaryMs, withTiming(1, { duration: dur, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
    } else {
      titleO.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
      titleY.value = withTiming(0, { duration: MS.quick, easing: EASE.enter });

      heroO.value = withDelay(OVERLAP.uiContentMs, withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
      heroY.value = withDelay(OVERLAP.uiContentMs, withTiming(0, { duration: MS.move, easing: EASE.enterSoft }));
      heroEnterS.value = withDelay(OVERLAP.uiContentMs, withTiming(1, { duration: MS.move, easing: EASE.enter }));

      shelfO.value = withDelay(MS.feedback, withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
      shelfY.value = withDelay(MS.feedback, withTiming(0, { duration: MS.quick, easing: EASE.enter }));
    }

    return () => {
      cancelAnimation(titleO);
      cancelAnimation(titleY);
      cancelAnimation(heroO);
      cancelAnimation(heroY);
      cancelAnimation(heroEnterS);
      cancelAnimation(shelfO);
      cancelAnimation(shelfY);
      cancelAnimation(heroPressSV);
      cancelAnimation(mascotSwapProgress);
      cancelAnimation(mascotLeanX);
      cancelAnimation(mascotRingS);
      cancelAnimation(mascotRingO);
      if (outgoingSwapTimerRef.current) {
        clearTimeout(outgoingSwapTimerRef.current);
        outgoingSwapTimerRef.current = null;
      }
    };
  }, [
    reducedMotion,
    titleO,
    titleY,
    heroO,
    heroY,
    heroEnterS,
    shelfO,
    shelfY,
    heroPressSV,
    mascotSwapProgress,
    mascotLeanX,
    mascotRingS,
    mascotRingO,
  ]);

  // Warm drumless title theme on Main Menu; hand off seamlessly to incoming screens without stopping mid-bar
  React.useEffect(() => {
    if (typeof band?.playScreenMusic === 'function') {
      band.playScreenMusic('title');
    }
    const syncAwaiting = () => {
      if (typeof isAudioAwaitingGesture === 'function') {
        setAwaitingAudioGesture(isAudioAwaitingGesture());
      }
    };
    syncAwaiting();
    const unsub =
      typeof subscribeAudioUnlock === 'function' ? subscribeAudioUnlock(syncAwaiting) : undefined;
    return () => {
      unsub?.();
      if (typeof band?.releaseScreenMusic === 'function') {
        band.releaseScreenMusic('title');
      } else if (typeof band?.stop === 'function' && band.current === 'title') {
        band.stop();
      }
    };
  }, []);

  const spotlight = useSpotlightOptional();
  const dismissSpotlight = spotlight?.dismissTransient;
  useEffect(() => {
    dismissSpotlight?.();
  }, [dismissSpotlight]);

  const handleAdventurePress = useCallback(() => {
    triggerHaptic('light');
    playSound('click');
    onSelectAdventure();
  }, [onSelectAdventure]);

  const handleHeroPressIn = useCallback(() => {
    setHeroPressed(true);
    heroPressSV.value = withTiming(1, {
      duration: BTN_PRESS.pressInMs,
      easing: EASE.ui,
      ...(reducedMotion ? STAYS : {}),
    });
    if (!reducedMotion) {
      mascotLeanX.value = withTiming(5, { duration: MS.feedback, easing: EASE.enter });
    }
  }, [heroPressSV, mascotLeanX, reducedMotion]);

  const handleHeroPressOut = useCallback(() => {
    setHeroPressed(false);
    if (reducedMotion) {
      heroPressSV.value = withTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui, ...STAYS });
    } else {
      heroPressSV.value = withSpring(0, SPRING.snappy);
      mascotLeanX.value = withSpring(0, SPRING.snappy);
    }
  }, [heroPressSV, mascotLeanX, reducedMotion]);

  const handleMascotTap = useCallback(() => {
    triggerHaptic('light');
    playSound('click');
    const prevIdx = mascotIndex;
    const nextIdx = (prevIdx + 1) % CHARACTERS.length;
    setOutgoingMascotIndex(prevIdx);
    setMascotIndex(nextIdx);
    reactionSeq.current += 1;
    setMascotReaction({ type: 'pet', id: reactionSeq.current });

    if (outgoingSwapTimerRef.current) {
      clearTimeout(outgoingSwapTimerRef.current);
      outgoingSwapTimerRef.current = null;
    }

    const swapDur = reducedMotion ? ACCESSIBLE.fadeMs : SPRITE_TX.swapBlendMs;
    cancelAnimation(mascotSwapProgress);
    mascotSwapProgress.value = 0;
    mascotSwapProgress.value = withTiming(1, {
      duration: swapDur,
      easing: reducedMotion ? EASE.ui : EASE.state,
      ...STAYS,
    });

    outgoingSwapTimerRef.current = setTimeout(() => {
      outgoingSwapTimerRef.current = null;
      setOutgoingMascotIndex(null);
    }, swapDur + 16);

    if (!reducedMotion) {
      mascotRingS.value = 0.8;
      mascotRingS.value = withTiming(1.52, { duration: MS.move, easing: EASE.enterSoft });
      mascotRingO.value = withSequence(
        withTiming(0.92, { duration: OVERLAP.uiContentMs, easing: EASE.ui }),
        withTiming(0, { duration: MS.move, easing: EASE.enterSoft })
      );
    }
  }, [mascotIndex, mascotSwapProgress, mascotRingS, mascotRingO, reducedMotion]);

  // Web mash-to-play (`Enter` / `Space` launches Hero Adventure CTA when no modal is open)
  useKeyboardNav({
    enabled: true,
    priority: KEY_PRIORITY.SCREEN,
    onConfirm: handleAdventurePress,
  });

  // Hero Adventure summary: first invitation on 0-star save, or next frontier foe & star tally
  const adventure = useMemo(() => {
    const fallbackLevel = MAIN_LEVELS[0];
    const fallbackFoe = levelFoe(fallbackLevel);
    if (!adventureSave) {
      return {
        title: 'Adventure',
        subtitle: 'Free your caged friends · Map, foes & stars',
        isFresh: false,
        stars: 0,
        frontierLevel: fallbackLevel,
        frontierFoe: fallbackFoe,
      };
    }
    try {
      const stars = totalStars(adventureSave);
      const next = getFrontierLevel(adventureSave);
      const foe = levelFoe(next);
      if (stars === 0 && Object.keys(adventureSave.plays).length === 0) {
        return {
          title: 'Play',
          subtitle: STORY_TAGLINE,
          isFresh: true,
          stars: 0,
          frontierLevel: next,
          frontierFoe: foe,
        };
      }
      const battleShort = formatBattleShort(next.id);
      const vsFoe = formatVsFoe(foe.name, Boolean(next.rules.sandbox));
      return {
        title: 'Continue',
        subtitle: `${battleShort} · ${vsFoe}   ★ ${stars}`,
        subtitlePrefix: `${battleShort} · ${vsFoe}`,
        isFresh: false,
        stars,
        frontierLevel: next,
        frontierFoe: foe,
      };
    } catch {
      return {
        title: 'Adventure',
        subtitle: 'Free your caged friends · Map, foes & stars',
        isFresh: false,
        stars: 0,
        frontierLevel: fallbackLevel,
        frontierFoe: fallbackFoe,
      };
    }
  }, [adventureSave]);

  const spire = useMemo(() => {
    try {
      const active = loadSpireRun();
      const hasActiveRun = Boolean(active && active.phase !== 'defeat' && active.phase !== 'victory');
      const meta = loadSpireMeta();
      if (hasActiveRun && active) {
        const actLabel = active.endless ? `Endless A${active.act}` : `Act ${active.act}`;
        return {
          hasPlayed: true,
          title: 'Starfall Summit',
          subtitle: `Resume ${actLabel} · Floor ${active.floor} · ${active.hearts}/${active.maxHearts} HP`,
          badge: 'LIVE RUN',
        };
      }
      if (meta.totalRuns > 0) {
        return {
          hasPlayed: true,
          title: 'Starfall Summit',
          subtitle: `Best Floor ${meta.bestFloor} · ${meta.victories} Win${meta.victories === 1 ? '' : 's'}`,
          badge: meta.highestAscensionUnlocked > 0 ? `A${meta.highestAscensionUnlocked}` : 'ROGUELIKE',
        };
      }
      return {
        hasPlayed: false,
        title: 'Starfall Summit',
        subtitle: 'Climb where the star fell · Summit Roguelike & Endless',
        badge: 'ROGUELIKE',
      };
    } catch {
      return {
        hasPlayed: false,
        title: 'Starfall Summit',
        subtitle: 'Climb where the star fell · Summit Roguelike & Endless',
        badge: 'ROGUELIKE',
      };
    }
  }, []);

  const hasPlayedFreePlay = useMemo(() => {
    try {
      if (FreePlayDifficultyStorage.get() !== null) return true;
      const rec = FreePlayRecordsStorage.load();
      return rec.zen.totalSets > 0 || Object.keys(rec.dailyHistory).length > 0;
    } catch {
      return false;
    }
  }, []);

  const hasPlayedPrism = useMemo(() => {
    try {
      const active = loadPrismRun();
      if (active && active.phase !== 'defeat' && active.phase !== 'victory') return true;
      return loadPrismMeta().totalRuns > 0;
    } catch {
      return false;
    }
  }, []);

  const hasPlayedAdventure = useMemo(() => {
    if (!adventureSave) return false;
    try {
      return (
        totalStars(adventureSave) > 0 ||
        Object.keys(adventureSave.plays).length > 0 ||
        (adventureSave.seenMechanics?.length ?? 0) > 0
      );
    } catch {
      return false;
    }
  }, [adventureSave]);

  const isBrandNewPlayer =
    !hasPlayedAdventure && !spire.hasPlayed && !hasPlayedFreePlay && !hasPlayedPrism;

  const prismVisible = Boolean(onSelectPrism && LabsStorage.isEnabled(showPrismLabs));

  const prism = useMemo(() => {
    if (!prismVisible) return null;
    try {
      const active = loadPrismRun();
      if (active && active.phase !== 'defeat' && active.phase !== 'victory') {
        const anteLabel = active.isEndless ? `Endless Ante ${active.ante}` : `Ante ${active.ante}`;
        return {
          title: 'Prism Deck',
          subtitle: `Resume ${anteLabel} · $${active.gold} · ${active.charms.length} Charm${active.charms.length === 1 ? '' : 's'}`,
          badge: 'LIVE RUN',
        };
      }
      const meta = loadPrismMeta();
      if (meta.totalRuns > 0) {
        return {
          title: 'Prism Deck',
          subtitle: `Turn-Based Combo Roguelike · Best A${meta.bestAnte} · ${meta.victories} Win${meta.victories === 1 ? '' : 's'}`,
          badge: 'LABS',
        };
      }
    } catch {
      // ignore storage errors
    }
    return {
      title: 'Prism Deck',
      subtitle: 'Turn-Based Combo Roguelike · Daily & Endless',
      badge: 'LABS',
    };
  }, [prismVisible]);

  const mascotCharacter = CHARACTERS[mascotIndex % CHARACTERS.length];
  const mascotEquippedCount = countEquippedCosmetics(getLoadout(mascotCharacter.name));
  const outgoingMascotCharacter =
    outgoingMascotIndex !== null ? CHARACTERS[outgoingMascotIndex % CHARACTERS.length] : null;
  const startHereQuip = START_HERE_QUIPS[mascotIndex % START_HERE_QUIPS.length];

  const titleStyle = useAnimatedStyle(() => ({
    opacity: titleO.value,
    transform: [{ translateY: titleY.value }],
  }));

  const heroCardStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return {
        opacity: heroO.value * (1 - heroPressSV.value * (1 - BTN_PRESS.reducedOpacity)),
        transform: [{ translateY: 0 }, { scale: 1 }],
      };
    }
    const pressScale = 1 - heroPressSV.value * (1 - SCALE.press);
    const pressY = heroPressSV.value * 3;
    return {
      opacity: heroO.value,
      transform: [
        { translateY: heroY.value + pressY },
        { scale: heroEnterS.value * pressScale },
      ],
    };
  });

  const mascotOutWrapStyle = useAnimatedStyle(() => {
    const p = mascotSwapProgress.value;
    const outOpacity = p >= 0.999 ? 0 : (1 - p) * (1 + 0.55 * p);
    const outScale = reducedMotion ? 1 : 1 - 0.05 * p;
    return {
      opacity: outOpacity,
      transform: [{ translateX: mascotLeanX.value }, { scale: outScale }],
    };
  });

  const mascotWrapStyle = useAnimatedStyle(() => {
    const p = mascotSwapProgress.value;
    const inScale = reducedMotion ? 1 : 0.95 + 0.05 * p;
    return {
      opacity: p,
      transform: [{ translateX: mascotLeanX.value }, { scale: inScale }],
    };
  });

  const mascotRingStyle = useAnimatedStyle(() => ({
    opacity: mascotRingO.value,
    transform: [{ scale: mascotRingS.value }],
  }));

  const shelfStyle = useAnimatedStyle(() => ({
    opacity: shelfO.value,
    transform: [{ translateY: shelfY.value }],
  }));

  const handleOpenDojo = () => {
    triggerHaptic('light');
    playSound('click');
    const url = resolveDojoUrl();
    void Linking.openURL(url).catch(() => {
      /* ignore if browser handler unavailable */
    });
  };

  const handleOpenStaticPage = (webPath: string, publicUrl: string) => {
    triggerHaptic('light');
    playSound('click');
    const url = resolveStaticSiteUrl(webPath, publicUrl);
    void Linking.openURL(url).catch(() => {
      /* ignore if browser handler unavailable */
    });
  };

  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;

  const heroFooter = (
    <Pressable
      onPress={handleAdventurePress}
      onPressIn={handleHeroPressIn}
      onPressOut={handleHeroPressOut}
      accessibilityRole="button"
      accessibilityLabel={`Adventure: ${adventure.title}`}
      testID="menu-adventure"
      style={[styles.heroFooterPlaque, WEB_POINTER]}
    >
      <PaperTextureLayer tone="cream" opacity={0.22} blendMode="multiply" borderRadius={12} />
      <View pointerEvents="none" style={styles.heroFooterCatchlight} />
      <View pointerEvents="none" style={styles.heroFooterStitch} />

      <View style={styles.heroTitleRow}>
        <Text style={[styles.heroTitle, WEB_TEXT_BALANCE]}>{adventure.title}</Text>
        {(adventure.isFresh || (keyboardActive && Platform.OS === 'web')) && (
          <View style={styles.heroTitlePills}>
            {adventure.isFresh && (
              <View style={styles.heroBadge}>
                <Text style={styles.heroBadgeText}>ADVENTURE</Text>
              </View>
            )}
            {keyboardActive && Platform.OS === 'web' && (
              <View style={styles.keycapBadge} testID="menu-enter-keycap">
                <Text style={styles.keycapBadgeText}>ENTER</Text>
              </View>
            )}
          </View>
        )}
      </View>
      <Text style={[styles.heroSubtitle, WEB_TEXT_PRETTY]} numberOfLines={2}>
        {'subtitlePrefix' in adventure && adventure.subtitlePrefix ? (
          <>
            {adventure.subtitlePrefix}
            {'   '}
            <Text style={styles.heroStarGlyph}>★</Text>
            {` ${adventure.stars}`}
          </>
        ) : (
          adventure.subtitle
        )}
      </Text>
    </Pressable>
  );

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {/* Full-bleed warm matte kraft-cream paper canvas */}
      <PaperTextureLayer tone="cream" opacity={0.88} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Cut-paper clouds, pines, stitched sage hills & white paper daisies */}
        <HomePaperScenery />

        {/* Single-Row Top Perimeter Bar: stitched warm-kraft/cream square paper tiles */}
        <View style={styles.topUtilityBar}>
          <View style={styles.utilityLeftGroup}>
            {onSelectLeaderboard && (
              <Pressable
                testID="menu-leaderboard-top"
                onPress={() => {
                  triggerHaptic('light');
                  playSound('click');
                  onSelectLeaderboard();
                }}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel="Open Leaderboards and Friends"
                style={({ pressed }) => [
                  styles.utilityTile,
                  styles.utilityTileGold,
                  PAPER_SHADOW.sm,
                  pressed && styles.menuButtonPressed,
                  WEB_POINTER,
                ]}
              >
                <View style={[styles.utilityTileInner, styles.utilityTileInnerGold]}>
                  <View pointerEvents="none" style={styles.utilityTileStitch} />
                  <Icon name="lorc/trophy" size={19} color="#B47C12" noShadow />
                </View>
              </Pressable>
            )}
            {!adventure.isFresh && (
              <Pressable
                testID="menu-dojo-link"
                onPress={handleOpenDojo}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="link"
                accessibilityLabel="Open TrioEvo Guide"
                style={({ pressed }) => [
                  styles.utilityTile,
                  PAPER_SHADOW.sm,
                  pressed && styles.menuButtonPressed,
                  WEB_POINTER,
                ]}
              >
                <View style={styles.utilityTileInner}>
                  <View pointerEvents="none" style={styles.utilityTileStitch} />
                  <Icon name="lorc/open-book" size={19} color="#A64B2A" noShadow />
                </View>
              </Pressable>
            )}
          </View>

          {Platform.OS === 'web' && awaitingAudioGesture && (
            <Pressable
              testID="menu-tap-for-music"
              onPress={() => {
                triggerHaptic('light');
                if (typeof unlockAudio === 'function') {
                  unlockAudio();
                }
                if (typeof isAudioAwaitingGesture === 'function') {
                  setAwaitingAudioGesture(isAudioAwaitingGesture());
                }
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Play music"
              style={({ pressed }) => [
                styles.musicUnlockPill,
                PAPER_SHADOW.sm,
                pressed && styles.menuButtonPressed,
                WEB_POINTER,
              ]}
            >
              <Icon name="delapouite/sound-on" size={13} color={PAPER.ink} noShadow />
              <Text style={styles.musicUnlockPillText} numberOfLines={1}>
                Play music
              </Text>
            </Pressable>
          )}

          <View style={styles.utilityRightGroup}>
            <Pressable
              testID="menu-style-store"
              onPress={() => {
                triggerHaptic('light');
                playSound('click');
                openStyleStore(mascotCharacter.name);
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`Open Free Style Store for ${mascotCharacter.name}`}
              style={({ pressed }) => [
                styles.utilityTile,
                PAPER_SHADOW.sm,
                pressed && styles.menuButtonPressed,
                WEB_POINTER,
              ]}
            >
              <View style={styles.utilityTileInner}>
                <View pointerEvents="none" style={styles.utilityTileStitch} />
                <Icon name="delapouite/jester-hat" size={19} color="#9E3A2E" noShadow />
              </View>
              {mascotEquippedCount > 0 && (
                <View style={styles.styleCountDot}>
                  <Text style={styles.styleCountDotText}>{mascotEquippedCount}</Text>
                </View>
              )}
            </Pressable>

            <Pressable
              onPress={() => {
                triggerHaptic('light');
                playSound('click');
                onSelectOptions();
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Options"
              testID="menu-options"
              style={({ pressed }) => [
                styles.utilityTile,
                PAPER_SHADOW.sm,
                pressed && styles.menuButtonPressed,
                WEB_POINTER,
              ]}
            >
              <View style={styles.utilityTileInner}>
                <View pointerEvents="none" style={styles.utilityTileStitch} />
                <Icon name="lorc/gear-hammer" size={19} color="#4A5564" noShadow />
              </View>
            </Pressable>
          </View>
        </View>

        {/* Center Extruded Cut-Paper TRIOEVO Logo + Swallowtail Subtitle Ribbon */}
        <Animated.View style={[styles.titleSection, titleStyle]}>
          <View style={styles.logoFrame} accessibilityLabel="TrioEvo">
            <LogoSparkles />
            <PaperTitle
              segments={TITLE_SEGMENTS}
              size={isNarrow ? 42 : 52}
              outlineColor={PAPER.stickerWhite}
              extrudeColor={PAPER.kraftRim}
              outlineWidth={isNarrow ? 4.5 : 5.5}
              extrudeDepth={4}
              textStyle={styles.logoPaperText}
            />
          </View>

          <PaperRibbon
            tone="cream"
            foldedTails
            size="md"
            style={styles.subtitleRibbon}
          >
            <Text style={[styles.pitch, WEB_TEXT_PRETTY]} testID="menu-pitch">
              {UNIFIED_ELEVATOR_PITCH}
            </Text>
          </PaperRibbon>
        </Animated.View>

        {/* Dominant 3D Recessed Cardboard Shadowbox Hero Card */}
        <View style={styles.menuSection}>
          <Animated.View
            {...(heroTilt.pointerHandlers as Record<string, unknown>)}
            style={[
              styles.heroStack,
              heroTilt.enabled ? heroTilt.tiltStyle : undefined,
              heroCardStyle,
            ]}
          >
            {isBrandNewPlayer && (
              <Pressable
                testID="menu-start-here"
                onPress={handleAdventurePress}
                onPressIn={handleHeroPressIn}
                onPressOut={handleHeroPressOut}
                accessibilityRole="button"
                accessibilityLabel={`Start here: ${startHereQuip}`}
                style={[
                  styles.startHereWrap,
                  !reducedMotion && styles.startHereTilted,
                  WEB_POINTER,
                ]}
              >
                <View style={[styles.startHereBubble, PAPER_SHADOW.sm]}>
                  <WashiTape
                    variant="gold"
                    angle={14}
                    width={36}
                    height={11}
                    opacity={0.82}
                    style={styles.startHereTape}
                  />
                  <View style={styles.startHerePill}>
                    <Icon name="delapouite/sparkles" size={12} color={PAPER.stickerWhite} noShadow />
                    <Text style={styles.startHerePillText}>START HERE!</Text>
                  </View>
                  <Text style={styles.startHereQuip}>{startHereQuip}</Text>
                </View>
                <View pointerEvents="none" style={styles.startHereTail} />
              </Pressable>
            )}

            <View style={[styles.heroShadowWrap, PAPER_SHADOW.lg]}>
              <CardboardShadowbox
                testID="menu-hero-surface"
                frameColor={PAPER.gold}
                innerWallColor="#A68559"
                backdropColor="#EDE0C7"
                stageHeight={130}
                radius={20}
                bevelDepth={10}
                style={styles.heroShadowboxClip}
                footer={heroFooter}
              >
              {/* Recessed miniature cut-paper meadow diorama stage */}
              <View style={styles.heroStage} testID="menu-hero-stage">
                <HeroDioramaBackdrop />

                <Pressable
                  testID="main-menu-mascot-tap"
                  onPress={handleMascotTap}
                  accessibilityRole="button"
                  accessibilityLabel={`Cheer ${mascotCharacter.name} and preview next companion`}
                  style={[styles.heroAvatarBadge, WEB_POINTER]}
                >
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      {
                        position: 'absolute',
                        width: 82,
                        height: 82,
                        borderRadius: 41,
                        borderWidth: 3.5,
                        borderColor: PAPER.gold,
                      },
                      mascotRingStyle,
                    ]}
                  />
                  {outgoingMascotCharacter && (
                    <Animated.View
                      pointerEvents="none"
                      testID="main-menu-mascot-outgoing"
                      style={[styles.mascotOutLayer, mascotOutWrapStyle]}
                    >
                      <FighterAvatar
                        key={`out-${outgoingMascotCharacter.name}`}
                        character={outgoingMascotCharacter}
                        size={78}
                        mood="idle"
                        animate={false}
                        lightweight
                        paperCutout
                        showStandeeBase
                        testID="main-menu-mascot-prev"
                      />
                    </Animated.View>
                  )}
                  <Animated.View style={mascotWrapStyle}>
                    <FighterAvatar
                      key={mascotCharacter.name}
                      character={mascotCharacter}
                      size={78}
                      mood={heroPressed ? 'anticipation' : 'idle'}
                      reaction={mascotReaction}
                      paperCutout
                      showStandeeBase
                      testID="main-menu-mascot"
                    />
                  </Animated.View>
                </Pressable>

                <Pressable
                  onPress={handleAdventurePress}
                  onPressIn={handleHeroPressIn}
                  onPressOut={handleHeroPressOut}
                  accessibilityRole="button"
                  accessibilityLabel={`Next: ${formatBattleShort(adventure.frontierLevel.id)} ${formatVsFoe(adventure.frontierFoe.name, Boolean(adventure.frontierLevel.rules.sandbox))}`}
                  style={[styles.heroStageRight, WEB_POINTER]}
                >
                  <View style={styles.heroVsCenter}>
                    <CrossedSwordsSticker />
                  </View>

                  <View style={styles.heroFoeBadge} testID="menu-frontier-foe">
                    <LivingBreath seedKey={`menu-foe-${adventure.frontierFoe.name}`} size={60} amplitude={0.036}>
                      <EnemyAvatar
                        enemy={adventure.frontierFoe}
                        size={60}
                        mood="idle"
                        animate={false}
                        lightweight
                        paperCutout
                        showStandeeBase
                      />
                    </LivingBreath>
                  </View>
                </Pressable>
              </View>
            </CardboardShadowbox>
            </View>
          </Animated.View>

          {/* Secondary Mode Shelf (Starfall Summit, Labs Prism Deck, Free Play) */}
          <Animated.View style={[styles.secondaryShelf, shelfStyle]}>
            <View style={styles.expandedModesStack}>
              {onSelectSpire && (
                <ModeCard
                  onPress={onSelectSpire}
                  variant="spire"
                  icon="lorc/mountaintop"
                  title={spire.title}
                  subtitle={spire.subtitle}
                  badge={spire.badge}
                  accessibilityLabel={`Starfall Summit: ${spire.subtitle}`}
                />
              )}

              {prismVisible && prism && onSelectPrism && (
                <ModeCard
                  onPress={onSelectPrism}
                  variant="prism"
                  icon="lorc/crystal-shine"
                  title={prism.title}
                  subtitle={prism.subtitle}
                  badge={prism.badge}
                  accessibilityLabel={`Prism Deck: ${prism.subtitle}`}
                />
              )}

              <ModeCard
                onPress={onSelectFreeplay}
                variant="freeplay"
                icon="lorc/archery-target"
                title="Free Play"
                subtitle="Relaxed matching · Daily 3-min"
              />
            </View>
          </Animated.View>
        </View>

        {/* Quiet Footer: Discord · Guide · Version on warm cream paper */}
        <View style={styles.bottomSection}>
          <View style={styles.footerActionRow}>
            <Pressable
              onPress={() => {
                triggerHaptic('light');
                playSound('click');
                void Linking.openURL(DISCORD_URL).catch(() => {
                  /* ignore */
                });
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              style={({ pressed }) => [
                styles.quietFooterLink,
                pressed && { opacity: 0.65 },
                WEB_POINTER,
              ]}
              accessibilityLabel="Join Discord"
              accessibilityRole="link"
            >
              <View style={styles.discordDot}>
                <Icon name="discord-symbol" size={11} color={COLORS.canvasWhite} noShadow />
              </View>
              <Text style={styles.quietDiscordText}>Discord</Text>
            </Pressable>

            {adventure.isFresh && (
              <>
                <Text style={styles.footerDot}>·</Text>
                <Pressable
                  testID="menu-dojo-link"
                  onPress={handleOpenDojo}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="link"
                  accessibilityLabel="Open TrioEvo Guide"
                  style={({ pressed }) => [
                    styles.quietFooterLink,
                    pressed && { opacity: 0.65 },
                    WEB_POINTER,
                  ]}
                >
                  <Icon name="lorc/open-book" size={13} color={PAPER.ink} noShadow />
                  <Text style={styles.quietGuideText}>Guide</Text>
                </Pressable>
              </>
            )}

            <Text style={styles.footerDot}>·</Text>
            <Text style={styles.footerText}>v{version}</Text>
          </View>

          {Platform.OS === 'web' && (
            <View style={styles.footerLegalRow} testID="menu-web-legal-footer">
              <Text style={styles.footerLegalText}>© 2026 PlayAid LLC</Text>
              <Text style={styles.footerDot}>·</Text>
              <Pressable
                testID="menu-about-link"
                onPress={() => handleOpenStaticPage(ABOUT_WEB_PATH, ABOUT_PUBLIC_URL)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="link"
                accessibilityLabel="About PlayAid LLC"
                style={({ pressed }) => [
                  styles.quietLegalLink,
                  pressed && { opacity: 0.65 },
                  WEB_POINTER,
                ]}
              >
                <Text style={styles.quietLegalLinkText}>About</Text>
              </Pressable>
              <Text style={styles.footerDot}>·</Text>
              <Pressable
                testID="menu-support-link"
                onPress={() => handleOpenStaticPage(SUPPORT_WEB_PATH, SUPPORT_PUBLIC_URL)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="link"
                accessibilityLabel="Player Support and FAQ"
                style={({ pressed }) => [
                  styles.quietLegalLink,
                  pressed && { opacity: 0.65 },
                  WEB_POINTER,
                ]}
              >
                <Text style={styles.quietLegalLinkText}>Support</Text>
              </Pressable>
              <Text style={styles.footerDot}>·</Text>
              <Pressable
                testID="menu-privacy-link"
                onPress={() => handleOpenStaticPage(PRIVACY_WEB_PATH, PRIVACY_PUBLIC_URL)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="link"
                accessibilityLabel="Privacy Policy"
                style={({ pressed }) => [
                  styles.quietLegalLink,
                  pressed && { opacity: 0.65 },
                  WEB_POINTER,
                ]}
              >
                <Text style={styles.quietLegalLinkText}>Privacy</Text>
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: PAPER.creamDeep,
    position: 'relative',
  },
  scroll: {
    flex: 1,
    zIndex: 1,
  },
  content: {
    position: 'relative',
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 14,
  },
  sceneryBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 410,
    zIndex: 0,
    overflow: 'hidden',
  },
  topUtilityBar: {
    position: 'relative',
    zIndex: 4,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    gap: 8,
  },
  utilityLeftGroup: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: 8,
  },
  utilityRightGroup: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: 8,
  },
  utilityTile: {
    position: 'relative',
    width: 44,
    height: 44,
    borderRadius: 12,
    padding: 3,
    backgroundColor: PAPER.kraft,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: PAPER.kraftRim,
    borderBottomColor: PAPER.corrugated,
  },
  utilityTileGold: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldEdge,
    borderBottomColor: '#A17415',
  },
  utilityTileInner: {
    flex: 1,
    borderRadius: 8.5,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  utilityTileInnerGold: {
    backgroundColor: '#FFF7D9',
  },
  utilityTileStitch: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderRadius: 6.5,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  musicUnlockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 1,
    gap: 4,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: '#FFF6D8',
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
  },
  musicUnlockPillText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.ink,
    flexShrink: 1,
  },
  styleCountDot: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: PAPER.crimson,
    borderWidth: 2,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 6,
  },
  styleCountDotText: {
    fontSize: 10.5,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    color: '#FFFFFF',
  },
  titleSection: {
    position: 'relative',
    zIndex: 3,
    alignItems: 'center',
    width: '100%',
    maxWidth: 500,
    alignSelf: 'center',
    gap: 6,
    marginTop: 2,
  },
  logoFrame: {
    position: 'relative',
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  logoSparklesLayer: {
    position: 'absolute',
    top: -8,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoPaperText: {
    letterSpacing: 2.2,
  },
  subtitleRibbon: {
    alignSelf: 'center',
    maxWidth: '94%',
  },
  pitch: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    lineHeight: 16.5,
    fontWeight: '800',
    color: PAPER.ink,
    textAlign: 'center',
    flexShrink: 1,
  },
  menuSection: {
    position: 'relative',
    zIndex: 3,
    gap: 12,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  heroStack: {
    width: '100%',
  },
  heroShadowWrap: {
    borderRadius: 20,
  },
  heroShadowboxClip: {
    overflow: 'hidden',
    shadowOpacity: 0,
    elevation: 0,
  },
  startHereWrap: {
    position: 'relative',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    marginHorizontal: 6,
    marginBottom: -4,
    zIndex: 5,
  },
  startHereTilted: {
    transform: [{ rotate: '-1deg' }],
  },
  startHereBubble: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    maxWidth: '100%',
    backgroundColor: PAPER.cream,
    borderRadius: 12,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  startHereTape: {
    position: 'absolute',
    top: -6,
    right: 12,
    zIndex: 6,
  },
  startHerePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.terracotta,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#9E4315',
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  startHerePillText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: '#FFFFFF',
  },
  startHereQuip: {
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 15.5,
    fontWeight: '800',
    color: PAPER.ink,
  },
  startHereTail: {
    position: 'absolute',
    left: 44,
    bottom: -5,
    width: 11,
    height: 11,
    backgroundColor: PAPER.cream,
    borderRightWidth: 1.5,
    borderBottomWidth: 1.5,
    borderColor: PAPER.kraftRim,
    transform: [{ rotate: '45deg' }],
  },
  heroStage: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    minHeight: 114,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 8,
    overflow: 'hidden',
    borderRadius: 8,
  },
  heroStageRight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    minHeight: 82,
    gap: 8,
    zIndex: 3,
  },
  heroAvatarBadge: {
    position: 'relative',
    minWidth: 78,
    minHeight: 82,
    alignItems: 'center',
    justifyContent: 'flex-end',
    zIndex: 3,
  },
  mascotOutLayer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  heroVsCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  heroFoeBadge: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    minWidth: 64,
    minHeight: 74,
  },
  heroFooterPlaque: {
    position: 'relative',
    backgroundColor: PAPER.gold,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: PAPER.goldEdge,
    borderBottomWidth: 4,
    borderBottomColor: '#A17415',
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    overflow: 'hidden',
  },
  heroFooterCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: PAPER_RIM.light,
    zIndex: 3,
  },
  heroFooterStitch: {
    position: 'absolute',
    top: 3.5,
    right: 3.5,
    bottom: 3.5,
    left: 3.5,
    borderRadius: 9,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 79, 14, 0.36)',
    zIndex: 3,
  },
  heroTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
    zIndex: 4,
  },
  heroTitlePills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroTitle: {
    fontFamily: DISPLAY_FONT,
    flexShrink: 1,
    fontSize: 25,
    fontWeight: '900',
    color: '#462D16',
    textTransform: 'uppercase',
    letterSpacing: 1.3,
    textAlign: 'center',
  },
  heroBadge: {
    backgroundColor: PAPER.ink,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  heroBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: PAPER.goldLight,
  },
  keycapBadge: {
    backgroundColor: PAPER.cream,
    borderRadius: 5,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.ink,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  keycapBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    color: PAPER.ink,
  },
  heroSubtitle: {
    fontFamily: BODY_FONT,
    fontSize: 13.5,
    lineHeight: 18,
    fontWeight: '800',
    color: '#4E341B',
    textAlign: 'center',
    zIndex: 4,
    flexShrink: 1,
  },
  heroStarGlyph: {
    color: '#FFF6B8',
    textShadowColor: '#8A5C0C',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 1.2,
  },
  secondaryShelf: {
    gap: 10,
  },
  expandedModesStack: {
    gap: 11,
  },
  modeCardOuter: {
    position: 'relative',
    borderRadius: 16,
  },
  modeCardOuterFramed: {
    backgroundColor: PAPER.cream,
    padding: 4,
    borderWidth: 1.5,
    borderColor: '#DACBB0',
    borderBottomWidth: 3.5,
    borderBottomColor: '#BDA988',
  },
  modeCardOuterCream: {
    backgroundColor: PAPER.cream,
    padding: 0,
    borderWidth: 1.5,
    borderColor: '#D8C9AE',
    borderBottomWidth: 4,
    borderBottomColor: '#BFA988',
    overflow: 'hidden',
  },
  modeCardTopRim: {
    position: 'absolute',
    top: 0,
    left: 10,
    right: 10,
    height: 1.2,
    zIndex: 8,
  },
  modeCardInner: {
    position: 'relative',
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 11,
    gap: 10,
    overflow: 'hidden',
  },
  spireInner: {
    backgroundColor: PAPER.teal,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PAPER.tealDark,
  },
  prismInner: {
    backgroundColor: '#193D3B',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#102A28',
  },
  freeplayInner: {
    backgroundColor: PAPER.cream,
    borderRadius: 14,
  },
  modeCardStitch: {
    position: 'absolute',
    top: 3.5,
    right: 3.5,
    bottom: 3.5,
    left: 3.5,
    borderRadius: 9,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    zIndex: 3,
  },
  modeMedallionSlot: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    zIndex: 4,
  },
  prismMedallion: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#254C49',
    borderWidth: 2,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summitSparkles: {
    position: 'relative',
    zIndex: 4,
    flexShrink: 0,
    marginLeft: -6,
  },
  menuButtonPressed: {
    transform: [{ scale: SCALE.press }, { translateY: 1.5 }],
    opacity: 0.94,
  },
  buttonTextContainer: {
    flex: 1,
    minWidth: 0,
    zIndex: 4,
  },
  buttonTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 2,
  },
  menuButtonText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.35,
    flexShrink: 1,
  },
  menuButtonTextLight: {
    color: '#FFFDF7',
  },
  menuButtonTextDark: {
    color: '#2A3746',
  },
  menuBadge: {
    position: 'relative',
    borderRadius: 6,
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    borderWidth: 1.2,
    overflow: 'hidden',
  },
  spireBadgePatch: {
    backgroundColor: '#DF782E',
    borderColor: '#A94F15',
  },
  prismBadgePatch: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldEdge,
  },
  freeplayBadgePatch: {
    backgroundColor: PAPER.walnut,
    borderColor: PAPER.ink,
  },
  menuBadgeStitch: {
    position: 'absolute',
    top: 1.5,
    right: 1.5,
    bottom: 1.5,
    left: 1.5,
    borderRadius: 4,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 250, 238, 0.45)',
  },
  menuBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.45,
  },
  spireBadgeText: {
    color: '#341D0C',
  },
  prismBadgeText: {
    color: PAPER.ink,
  },
  freeplayBadgeText: {
    color: PAPER.goldLight,
  },
  menuButtonSubtext: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    lineHeight: 16.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  menuButtonSubtextLight: {
    color: '#E9F2EE',
  },
  menuButtonSubtextDark: {
    color: '#5C4C3E',
  },
  bottomSection: {
    position: 'relative',
    zIndex: 3,
    alignItems: 'center',
    paddingTop: 4,
  },
  footerActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: '100%',
    gap: 10,
  },
  quietFooterLink: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  discordDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#5865F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quietDiscordText: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#46526A',
  },
  quietGuideText: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
  },
  footerDot: {
    fontSize: 12,
    fontWeight: '700',
    color: PAPER.inkMuted,
    opacity: 0.45,
  },
  footerText: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 11.5,
    fontWeight: '600',
    color: PAPER.inkMuted,
    opacity: 0.8,
    letterSpacing: 0.5,
  },
  footerLegalRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: '100%',
    gap: 8,
    marginTop: 2,
  },
  footerLegalText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '600',
    color: PAPER.inkMuted,
    opacity: 0.78,
  },
  quietLegalLink: {
    minHeight: 28,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  quietLegalLinkText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.inkMuted,
    opacity: 0.85,
    textDecorationLine: 'underline',
  },
});

export default MainMenu;
