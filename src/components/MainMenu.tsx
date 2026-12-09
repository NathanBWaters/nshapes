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
  type TextStyle,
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
  CraftIcon,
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
  { text: 'TRIO', color: '#2B3E52' },
  { text: 'EVO', color: '#E56622' },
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
 * Full-bleed cut-paper sky clouds, folded origami pine trees, 4 overlapping
 * shaded olive/sage/moss rolling hills with real cast drop shadows, scalloped
 * paper bushes, cut-paper daisies with stems, and grass tufts (zero frame loops).
 */
const HomePaperScenery: React.FC = React.memo(function HomePaperScenery() {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!HAS_SVG_CORE) return null;

  const renderCloud = (key: string, d: string, tx = 0, ty = 0, scale = 1) => (
    <G key={key} transform={`translate(${tx}, ${ty}) scale(${scale})`}>
      <Path d={d} fill={PAPER.ink} fillOpacity={0.07} transform="translate(0, 5)" />
      <Path d={d} fill={PAPER.ink} fillOpacity={0.11} transform="translate(1.2, 2.8)" />
      <Path d={d} fill="#FDFBF6" stroke="#E5DAC6" strokeWidth={1.05} strokeLinejoin="round" />
      <Path d={d} fill="#FFFFFF" fillOpacity={0.42} transform="translate(0, -1) scale(0.985)" />
    </G>
  );

  const renderDaisy = (
    key: string,
    cx: number,
    cy: number,
    r: number,
    stemH = 14,
    lean = 0
  ) => (
    <G key={key}>
      {/* Stem & tiny cut-paper leaves */}
      {stemH > 0 && (
        <>
          <Path
            d={`M ${cx + lean} ${cy + stemH} Q ${cx + lean * 0.4} ${cy + stemH * 0.55} ${cx} ${cy + r * 0.6}`}
            fill="none"
            stroke="#466B39"
            strokeWidth={Math.max(1.3, r * 0.3)}
            strokeLinecap="round"
          />
          <Ellipse
            cx={cx - r * 0.72 + lean * 0.5}
            cy={cy + stemH * 0.68}
            rx={r * 0.68}
            ry={r * 0.28}
            fill="#5C8649"
            transform={`rotate(-28 ${cx - r * 0.72 + lean * 0.5} ${cy + stemH * 0.68})`}
          />
          <Ellipse
            cx={cx + r * 0.68 + lean * 0.5}
            cy={cy + stemH * 0.72}
            rx={r * 0.64}
            ry={r * 0.26}
            fill="#4E773E"
            transform={`rotate(24 ${cx + r * 0.68 + lean * 0.5} ${cy + stemH * 0.72})`}
          />
        </>
      )}
      {/* Soft flower shadow */}
      <Circle cx={cx + 0.8} cy={cy + 2.2} r={r * 1.48} fill={PAPER.ink} fillOpacity={0.14} />
      {/* 7 crisp rounded white cut-paper petals */}
      {[0, 51, 102, 154, 205, 257, 308].map(deg => {
        const rad = (deg * Math.PI) / 180;
        const px = cx + Math.cos(rad) * r * 0.94;
        const py = cy + Math.sin(rad) * r * 0.94;
        return (
          <Ellipse
            key={deg}
            cx={px}
            cy={py}
            rx={r * 0.58}
            ry={r * 0.42}
            fill="#FCF9F2"
            stroke="#D9CCB4"
            strokeWidth={0.55}
            transform={`rotate(${deg} ${px} ${py})`}
          />
        );
      })}
      {/* Sunny yellow center */}
      <Circle cx={cx} cy={cy} r={r * 0.56} fill="#F4C744" stroke="#B68317" strokeWidth={0.65} />
      <Circle cx={cx - r * 0.14} cy={cy - r * 0.14} r={r * 0.18} fill="#FFF7C8" />
    </G>
  );

  const renderGrassTuft = (key: string, x: number, y: number, scale = 1, fill = '#5C8447') => (
    <G key={key} transform={`translate(${x}, ${y}) scale(${scale})`}>
      <Ellipse cx={0} cy={1.8} rx={9} ry={2.2} fill={PAPER.ink} fillOpacity={0.14} />
      <Polygon points="-7,1 -10,-7 -3,1 -4,-10 0,1 3,-11 4,1 9,-6 7,1" fill={fill} />
      <Polygon points="-3,1 -1,-8 2,1 6,-5 5,1" fill="#77A35D" />
    </G>
  );

  const renderOrigamiPine = (
    key: string,
    cx: number,
    baseY: number,
    scale: number,
    palette: 'deep' | 'mid' | 'sage'
  ) => {
    const lit1 = palette === 'deep' ? '#4C7A4C' : palette === 'mid' ? '#5E8E57' : '#73A268';
    const shd1 = palette === 'deep' ? '#365D38' : palette === 'mid' ? '#466F42' : '#588250';
    const lit2 = palette === 'deep' ? '#598A56' : palette === 'mid' ? '#6D9F62' : '#82B174';
    const shd2 = palette === 'deep' ? '#406A40' : palette === 'mid' ? '#517D4B' : '#639059';
    const lit3 = palette === 'deep' ? '#6A9C64' : palette === 'mid' ? '#7DB06F' : '#92C182';
    const shd3 = palette === 'deep' ? '#4E7B4C' : palette === 'mid' ? '#5E8D56' : '#719F66';
    return (
      <G key={key} transform={`translate(${cx}, ${baseY}) scale(${scale})`}>
        {/* Soft grounded shadow */}
        <Ellipse cx={3} cy={3.5} rx={22} ry={5} fill={PAPER.ink} fillOpacity={0.2} />
        {/* Shaded wooden trunk */}
        <Rect x={-5} y={-15} width={10} height={18} rx={2} fill="#7E5536" stroke="#4D321D" strokeWidth={1.1} />
        <Rect x={0} y={-15} width={5} height={18} rx={1.2} fill="#5C3B22" />
        {/* Bottom folded paper cone + overhang shadow */}
        <Polygon points="0,-40 -24,-10 24,-10" fill={PAPER.ink} fillOpacity={0.18} transform="translate(2.2, 3.2)" />
        <Polygon points="0,-42 -24,-12 0,-12" fill={lit1} />
        <Polygon points="0,-42 24,-12 0,-12" fill={shd1} />
        <Polygon points="0,-42 -24,-12 24,-12" fill="none" stroke="#2F5131" strokeWidth={0.95} strokeLinejoin="round" />
        {/* Middle folded paper cone + overhang shadow */}
        <Polygon points="0,-60 -19,-30 19,-30" fill={PAPER.ink} fillOpacity={0.17} transform="translate(1.8, 2.8)" />
        <Polygon points="0,-62 -19,-31 0,-31" fill={lit2} />
        <Polygon points="0,-62 19,-31 0,-31" fill={shd2} />
        <Polygon points="0,-62 -19,-31 19,-31" fill="none" stroke="#3B613C" strokeWidth={0.95} strokeLinejoin="round" />
        {/* Top folded paper cone */}
        <Polygon points="0,-78 -13,-50 13,-50" fill={PAPER.ink} fillOpacity={0.16} transform="translate(1.4, 2.4)" />
        <Polygon points="0,-80 -13,-51 0,-51" fill={lit3} />
        <Polygon points="0,-80 13,-51 0,-51" fill={shd3} />
        <Polygon points="0,-80 -13,-51 13,-51" fill="none" stroke="#476F46" strokeWidth={0.95} strokeLinejoin="round" />
        {/* Subtle sunlit origami center-crease highlight */}
        <Line x1={-0.6} y1={-77} x2={-0.6} y2={-13} stroke="#E4F2D7" strokeOpacity={0.34} strokeWidth={1.1} />
      </G>
    );
  };

  const renderScallopedBush = (key: string, dBack: string, dFront: string, backFill = '#4E7745', frontFill = '#669355') => (
    <G key={key}>
      <Path d={dBack} fill="#2C3A1C" fillOpacity={0.2} transform="translate(1, 3)" />
      <Path d={dBack} fill={backFill} />
      <Path d={dFront} fill="#2C3A1C" fillOpacity={0.14} transform="translate(0, -1.2)" />
      <Path d={dFront} fill={frontFill} />
    </G>
  );

  return (
    <View pointerEvents="none" style={styles.sceneryBackdrop}>
      <Svg width="100%" height={430} viewBox="0 0 400 430" preserveAspectRatio="xMidYMin slice">
        {HAS_SVG_GRADIENT && (
          <Defs>
            <LinearGradient id={`hm-hill1-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#CFDDC2" />
              <Stop offset="1" stopColor="#BACCA9" />
            </LinearGradient>
            <LinearGradient id={`hm-hill2-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#B6CCA0" />
              <Stop offset="1" stopColor="#9AB582" />
            </LinearGradient>
            <LinearGradient id={`hm-hill3-${uid}`} x1="0.1" y1="0" x2="0.9" y2="1">
              <Stop offset="0" stopColor="#A9C386" />
              <Stop offset="0.55" stopColor="#94B274" />
              <Stop offset="1" stopColor="#81A162" />
            </LinearGradient>
            <LinearGradient id={`hm-hill4-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#83A564" />
              <Stop offset="0.6" stopColor="#709254" />
              <Stop offset="1" stopColor="#628448" />
            </LinearGradient>
            <LinearGradient id={`hm-fade-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={PAPER.creamDeep} stopOpacity="0" />
              <Stop offset="0.62" stopColor={PAPER.creamDeep} stopOpacity="0" />
              <Stop offset="0.88" stopColor={PAPER.creamDeep} stopOpacity="0.84" />
              <Stop offset="1" stopColor={PAPER.creamDeep} stopOpacity="1" />
            </LinearGradient>
          </Defs>
        )}

        {/* Embossed puffy cut-paper clouds matching t1_out_01 */}
        {renderCloud(
          'c-top-right',
          'M 234 74 C 234 65, 245 62, 252 66 C 258 55, 278 55, 283 66 C 292 64, 300 70, 298 76 Z'
        )}
        {renderCloud(
          'c-top-mid',
          'M 110 92 C 110 83, 121 80, 128 84 C 134 73, 152 73, 158 84 C 166 83, 173 88, 171 95 Z'
        )}
        {renderCloud(
          'c-left',
          'M -10 132 C -8 114, 12 108, 25 117 C 34 102, 56 106, 61 120 C 71 119, 80 126, 78 136 L -10 136 Z'
        )}
        {renderCloud(
          'c-right',
          'M 340 144 C 340 133, 353 129, 361 134 C 368 122, 389 122, 396 133 C 405 133, 412 139, 412 148 L 340 148 Z'
        )}

        {/* HILL LAYER 1: Far misty sage-cream rolling ridges */}
        <Path
          d="M -12 224 Q 74 178 164 212 Q 258 174 346 204 Q 380 192 412 206 L 412 400 L -12 400 Z"
          fill={HAS_SVG_GRADIENT ? `url(#hm-hill1-${uid})` : '#C9D8BC'}
        />

        {/* Distant scalloped bushes perched along the far hill horizon (soft borderless cardstock) */}
        {renderScallopedBush(
          'b-far-mid',
          'M 228 228 C 230 218, 242 216, 248 221 C 254 212, 270 214, 274 222 C 281 221, 286 226, 285 230 L 228 230 Z',
          'M 234 229 C 236 223, 245 221, 250 225 C 256 218, 268 220, 271 226 C 276 226, 279 228, 279 230 L 234 230 Z',
          '#6A905E',
          '#7EA570'
        )}
        {renderScallopedBush(
          'b-far-l',
          'M 94 232 C 96 223, 108 221, 114 226 C 120 218, 134 219, 138 227 C 145 227, 149 231, 148 234 L 94 234 Z',
          'M 100 233 C 102 227, 111 225, 116 229 C 121 223, 132 224, 135 230 L 100 233 Z',
          '#6A905E',
          '#7EA570'
        )}

        {/* HILL LAYER 2: Cool sage rolling hill casting soft olive-brown drop shadow onto Hill 1 */}
        <Path
          d="M -12 234 Q 108 200 206 236 Q 308 198 412 228 L 412 410 L -12 410 Z"
          fill="#2C3A1C"
          fillOpacity={0.09}
          transform="translate(0, -6.5)"
        />
        <Path
          d="M -12 234 Q 108 200 206 236 Q 308 198 412 228 L 412 410 L -12 410 Z"
          fill="#2C3A1C"
          fillOpacity={0.2}
          transform="translate(0, -2.5)"
        />
        <Path
          d="M -12 234 Q 108 200 206 236 Q 308 198 412 228 L 412 410 L -12 410 Z"
          fill={HAS_SVG_GRADIENT ? `url(#hm-hill2-${uid})` : '#AAC295'}
        />

        {/* Softly framed Left & Right Origami Folded Pine Tree Clusters tucked cleanly outside ribbon ends */}
        {renderOrigamiPine('pl-back', 40, 234, 0.68, 'sage')}
        {renderOrigamiPine('pl-mid', 15, 240, 0.92, 'mid')}
        {renderOrigamiPine('pl-edge', -8, 244, 0.82, 'deep')}
        {renderOrigamiPine('pr-back', 360, 234, 0.68, 'sage')}
        {renderOrigamiPine('pr-mid', 385, 240, 0.92, 'mid')}
        {renderOrigamiPine('pr-edge', 408, 244, 0.82, 'deep')}

        {/* HILL LAYER 3: Sunlit olive-meadow cut-paper hill with warm directional cast shadow */}
        <Path
          d="M -12 256 Q 94 220 206 260 Q 312 218 412 250 L 412 420 L -12 420 Z"
          fill="#2C3A1C"
          fillOpacity={0.1}
          transform="translate(0, -6.5)"
        />
        <Path
          d="M -12 256 Q 94 220 206 260 Q 312 218 412 250 L 412 420 L -12 420 Z"
          fill="#2C3A1C"
          fillOpacity={0.24}
          transform="translate(0, -2.5)"
        />
        <Path
          d="M -12 256 Q 94 220 206 260 Q 312 218 412 250 L 412 420 L -12 420 Z"
          fill={HAS_SVG_GRADIENT ? `url(#hm-hill3-${uid})` : '#9BB87F'}
        />

        {/* HILL LAYER 4: Deep mossy olive foreground flanks sweeping around the Hero Shadowbox */}
        <Path
          d="M -12 280 Q 88 244 184 284 Q 292 240 412 274 L 412 430 L -12 430 Z"
          fill="#2C3A1C"
          fillOpacity={0.11}
          transform="translate(0, -6.5)"
        />
        <Path
          d="M -12 280 Q 88 244 184 284 Q 292 240 412 274 L 412 430 L -12 430 Z"
          fill="#2C3A1C"
          fillOpacity={0.24}
          transform="translate(0, -2.5)"
        />
        <Path
          d="M -12 280 Q 88 244 184 284 Q 292 240 412 274 L 412 430 L -12 430 Z"
          fill={HAS_SVG_GRADIENT ? `url(#hm-hill4-${uid})` : '#7B9D5E'}
        />

        {/* Foreground scalloped dark-green cut-paper bushes */}
        {renderScallopedBush(
          'b-fg-l',
          'M -6 272 C -2 256, 16 254, 24 261 C 32 248, 52 250, 56 263 C 66 263, 72 271, 70 278 L -6 278 Z',
          'M 2 276 C 6 265, 19 262, 26 267 C 33 257, 48 259, 52 269 C 59 269, 63 273, 62 278 L 2 278 Z'
        )}
        {renderScallopedBush(
          'b-fg-r',
          'M 332 274 C 334 261, 348 257, 356 263 C 364 251, 384 253, 389 264 C 398 264, 406 271, 406 278 L 332 278 Z',
          'M 340 276 C 343 267, 354 264, 360 269 C 367 259, 382 261, 386 270 C 393 270, 398 274, 398 278 L 340 278 Z'
        )}

        {/* Detailed cut-paper white daisies with stems & sunlit centers */}
        {renderDaisy('d-l1', 42, 260, 6.4, 15, -2)}
        {renderDaisy('d-l2', 71, 270, 5.1, 12, 1.5)}
        {renderDaisy('d-l3', 100, 256, 3.8, 9, -1)}
        {renderDaisy('d-r1', 348, 264, 6.0, 14, 1.5)}
        {renderDaisy('d-r2', 318, 274, 4.4, 10, -1)}
        {renderDaisy('d-r3', 284, 256, 3.6, 8, 1)}

        {/* Plump filled cut-paper grass tufts scattered across olive slopes */}
        {renderGrassTuft('gt-1', 128, 264, 0.92, '#577E44')}
        {renderGrassTuft('gt-2', 176, 254, 0.72, '#628A4E')}
        {renderGrassTuft('gt-3', 248, 260, 0.85, '#577E44')}
        {renderGrassTuft('gt-4', 302, 266, 0.96, '#4D733C')}
        {renderGrassTuft('gt-5', 22, 286, 0.88, '#466A36')}
        {renderGrassTuft('gt-6', 376, 286, 0.88, '#466A36')}

        {/* Soft fade into warm cream paper behind lower half of Hero shadowbox */}
        {HAS_SVG_GRADIENT && (
          <Rect x="0" y="0" width="400" height="430" fill={`url(#hm-fade-${uid})`} />
        )}
      </Svg>
    </View>
  );
});

/** Cut-paper gold stars & confetti scraps orbiting TRIOEVO with >= 12px clear gutter from T and O. */
const LogoSparkles: React.FC = React.memo(function LogoSparkles() {
  if (!HAS_SVG_CORE) return null;
  return (
    <View pointerEvents="none" style={styles.logoSparklesLayer}>
      <Svg width="100%" height={86} viewBox="0 0 364 86" preserveAspectRatio="xMidYMid meet">
        {/* Left compact 16px warm-gold 4-point sparkle + paper confetti cleanly clear of T */}
        <Polygon
          points="20,42 22.8,49.2 30,52 22.8,54.8 20,62 17.2,54.8 10,52 17.2,49.2"
          fill={PAPER.ink}
          fillOpacity={0.14}
          transform="translate(1, 2)"
        />
        <Polygon
          points="20,42 22.8,49.2 30,52 22.8,54.8 20,62 17.2,54.8 10,52 17.2,49.2"
          fill={PAPER.gold}
          stroke={PAPER.goldEdge}
          strokeWidth={0.85}
          strokeLinejoin="round"
        />
        <Polygon points="20,42 22.8,49.2 30,52 20,52" fill="#FFE885" />
        <Rect x={14} y={32} width={9} height={3.2} rx={1.5} fill="#F9DF7B" transform="rotate(20 18 33)" />
        <Rect x={34} y={14} width={7.5} height={4.4} rx={1.2} fill="#88B685" transform="rotate(-24 38 16)" />
        <Rect x={6} y={44} width={5.5} height={3.6} rx={1} fill="#86C0CE" transform="rotate(30 9 46)" />
        <Rect x={30} y={64} width={8.5} height={3.2} rx={1.4} fill="#E48864" transform="rotate(-40 34 65)" />

        {/* Right compact 18px warm-gold 5-point star + paper scraps cleanly clear of O */}
        <Polygon
          points="332,12 335.2,20.2 344,20.2 337,25.5 339.6,34 332,28.8 324.4,34 327,25.5 320,20.2 328.8,20.2"
          fill={PAPER.ink}
          fillOpacity={0.15}
          transform="translate(1.2, 2.2)"
        />
        <Polygon
          points="332,12 335.2,20.2 344,20.2 337,25.5 339.6,34 332,28.8 324.4,34 327,25.5 320,20.2 328.8,20.2"
          fill={PAPER.gold}
          stroke={PAPER.goldEdge}
          strokeWidth={0.95}
          strokeLinejoin="round"
        />
        <Polygon points="332,12 335.2,20.2 344,20.2 332,23" fill="#FFE885" />
        <Polygon
          points="302,8 304,13 309,15 304,17 302,22 300,17 295,15 300,13"
          fill={PAPER.gold}
          stroke={PAPER.goldDark}
          strokeWidth={0.55}
        />
        <Polygon
          points="284,4 285.4,7.5 289,9 285.4,10.5 284,14 282.6,10.5 279,9 282.6,7.5"
          fill="#F9DF7B"
        />
        <Rect x={316} y={10} width={3.2} height={10} rx={1.4} fill={PAPER.goldDark} transform="rotate(14 318 15)" />
        <Rect x={348} y={16} width={7.5} height={4.2} rx={1.2} fill="#7DB1BC" transform="rotate(-26 352 18)" />
        <Rect x={336} y={48} width={5.8} height={5.6} rx={1.2} fill="#E36D48" transform="rotate(24 339 51)" />
        <Rect x={338} y={36} width={10} height={3.2} rx={1.4} fill={PAPER.goldDark} transform="rotate(-20 343 38)" />
      </Svg>
    </View>
  );
});

/** Miniature layered cut-paper meadow diorama inside the recessed Hero CardboardShadowbox. */
const HeroDioramaBackdrop: React.FC = React.memo(function HeroDioramaBackdrop() {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!HAS_SVG_CORE) return null;

  const renderMiniPine = (key: string, cx: number, baseY: number, scale: number) => (
    <G key={key} transform={`translate(${cx}, ${baseY}) scale(${scale})`}>
      <Ellipse cx={1.5} cy={2.5} rx={15} ry={3.5} fill={PAPER.ink} fillOpacity={0.18} />
      <Rect x={-3.2} y={-11} width={6.4} height={13} rx={1.2} fill="#6E4A2F" />
      <Polygon points="0,-33 -17,-8 17,-8" fill={PAPER.ink} fillOpacity={0.14} transform="translate(1.4, 2)" />
      <Polygon points="0,-34 -17,-9 0,-9" fill="#527F50" />
      <Polygon points="0,-34 17,-9 0,-9" fill="#3E653E" />
      <Polygon points="0,-49 -13,-23 13,-23" fill={PAPER.ink} fillOpacity={0.13} transform="translate(1.2, 1.8)" />
      <Polygon points="0,-50 -13,-24 0,-24" fill="#63935E" />
      <Polygon points="0,-50 13,-24 0,-24" fill="#4C774A" />
      <Polygon points="0,-62 -9,-38 0,-38" fill="#76A76F" />
      <Polygon points="0,-62 9,-38 0,-38" fill="#5B8957" />
    </G>
  );

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
      <Svg width="100%" height="100%" viewBox="0 0 320 150" preserveAspectRatio="xMidYMax slice">
        {HAS_SVG_GRADIENT && (
          <Defs>
            <LinearGradient id={`hd-sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#ECE1C9" />
              <Stop offset="0.68" stopColor="#E6D7BA" />
              <Stop offset="1" stopColor="#D9C7A6" />
            </LinearGradient>
            <LinearGradient id={`hd-hill-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#A1BE85" />
              <Stop offset="1" stopColor="#7FA064" />
            </LinearGradient>
            <LinearGradient id={`hd-ray-${uid}`} x1="0.5" y1="0" x2="0.5" y2="1">
              <Stop offset="0" stopColor="#FFF5CC" stopOpacity="0.46" />
              <Stop offset="1" stopColor="#F4C744" stopOpacity="0" />
            </LinearGradient>
          </Defs>
        )}

        <Rect x="0" y="0" width="320" height="150" fill={HAS_SVG_GRADIENT ? `url(#hd-sky-${uid})` : '#E8DBC2'} />

        {/* Subtle warm golden radial starburst rays + 3 small warm-gold sparkles behind center matchup */}
        <G opacity={0.78}>
          <Polygon points="160,82 118,0 144,0" fill={HAS_SVG_GRADIENT ? `url(#hd-ray-${uid})` : '#FFF4C4'} />
          <Polygon points="160,82 176,0 202,0" fill={HAS_SVG_GRADIENT ? `url(#hd-ray-${uid})` : '#FFF4C4'} />
          <Polygon points="160,82 48,14 78,0" fill={HAS_SVG_GRADIENT ? `url(#hd-ray-${uid})` : '#FFF4C4'} />
          <Polygon points="160,82 242,0 272,14" fill={HAS_SVG_GRADIENT ? `url(#hd-ray-${uid})` : '#FFF4C4'} />
          <Polygon points="160,22 162,27 167,29 162,31 160,36 158,31 153,29 158,27" fill={PAPER.gold} fillOpacity={0.85} />
          <Polygon points="122,42 123.5,46 127.5,47.5 123.5,49 122,53 120.5,49 116.5,47.5 120.5,46" fill="#F9DF7B" fillOpacity={0.9} />
          <Polygon points="198,38 199.5,42 203.5,43.5 199.5,45 198,49 196.5,45 192.5,43.5 196.5,42" fill="#F9DF7B" fillOpacity={0.9} />
        </G>

        {/* Warm recessed cut-paper clouds with soft drop shadows */}
        <G>
          <Path
            d="M 68 42 C 68 35, 78 32, 84 36 C 89 27, 106 27, 111 36 C 118 35, 124 40, 122 44 L 68 44 Z"
            fill={PAPER.ink}
            fillOpacity={0.1}
            transform="translate(1, 2.2)"
          />
          <Path
            d="M 68 42 C 68 35, 78 32, 84 36 C 89 27, 106 27, 111 36 C 118 35, 124 40, 122 44 L 68 44 Z"
            fill="#F7F1E3"
            stroke="#DFD2BA"
            strokeWidth={0.8}
          />
          <Path
            d="M 186 35 C 186 29, 195 27, 200 30 C 205 22, 218 22, 222 30 C 229 29, 233 33, 232 37 L 186 37 Z"
            fill={PAPER.ink}
            fillOpacity={0.09}
            transform="translate(1, 2)"
          />
          <Path
            d="M 186 35 C 186 29, 195 27, 200 30 C 205 22, 218 22, 222 30 C 229 29, 233 33, 232 37 L 186 37 Z"
            fill="#F6EFE0"
            stroke="#DFD2BA"
            strokeWidth={0.8}
          />
          <Path
            d="M 248 48 C 248 41, 258 38, 264 42 C 270 33, 287 33, 292 42 C 300 41, 306 46, 305 51 L 248 51 Z"
            fill={PAPER.ink}
            fillOpacity={0.09}
            transform="translate(1, 2.2)"
          />
          <Path
            d="M 248 48 C 248 41, 258 38, 264 42 C 270 33, 287 33, 292 42 C 300 41, 306 46, 305 51 L 248 51 Z"
            fill="#F6EFE0"
            stroke="#DFD2BA"
            strokeWidth={0.8}
          />
        </G>

        {/* Distant muted sage hills inside shadowbox */}
        <Path
          d="M -6 112 Q 68 78 156 102 Q 246 74 326 104 L 326 154 L -6 154 Z"
          fill="#B6C4AC"
        />

        {/* Folded origami miniature pine trees flanking both sides */}
        {renderMiniPine('mp-l2', 44, 114, 0.72)}
        {renderMiniPine('mp-l1', 20, 120, 0.96)}
        {renderMiniPine('mp-r2', 274, 114, 0.74)}
        {renderMiniPine('mp-r1', 298, 120, 0.95)}

        {/* Mid sage-green rolling paper ridge with cast shadow */}
        <Path
          d="M -6 120 Q 82 95 162 118 Q 244 92 326 118 L 326 154 L -6 154 Z"
          fill={PAPER.ink}
          fillOpacity={0.14}
          transform="translate(0, -2.8)"
        />
        <Path
          d="M -6 120 Q 82 95 162 118 Q 244 92 326 118 L 326 154 L -6 154 Z"
          fill={HAS_SVG_GRADIENT ? `url(#hd-hill-${uid})` : '#96B57E'}
        />

        {/* Warm sandy kraft-meadow floor strip */}
        <Path
          d="M -6 125 Q 96 116 164 126 Q 246 117 326 125 L 326 154 L -6 154 Z"
          fill={PAPER.ink}
          fillOpacity={0.12}
          transform="translate(0, -2)"
        />
        <Path
          d="M -6 125 Q 96 116 164 126 Q 246 117 326 125 L 326 154 L -6 154 Z"
          fill="#DFCFAD"
        />

        {/* Left & right overlapping sage cut-paper foreground hill mounds */}
        <Path
          d="M -6 132 Q 50 105 128 136 L 128 154 L -6 154 Z"
          fill={PAPER.ink}
          fillOpacity={0.14}
          transform="translate(0, -2.2)"
        />
        <Path
          d="M -6 132 Q 50 105 128 136 L 128 154 L -6 154 Z"
          fill="#85A96F"
        />
        <Path
          d="M 188 137 Q 252 103 326 130 L 326 154 L 188 154 Z"
          fill={PAPER.ink}
          fillOpacity={0.14}
          transform="translate(0, -2.2)"
        />
        <Path
          d="M 188 137 Q 252 103 326 130 L 326 154 L 188 154 Z"
          fill="#85A96F"
        />

        {/* Miniature cut-paper grass tufts on center stage floor */}
        <Polygon points="122,145 120,136 126,145 128,133 131,145 135,137 136,145" fill="#63894E" />
        <Polygon points="184,139 182,131 187,139 189,129 192,139 196,132 197,139" fill="#63894E" />
        <Polygon points="156,146 155,140 159,146 161,139 163,146" fill="#759B5E" />
      </Svg>
    </View>
  );
});

/**
 * Lush multi-layered die-cut sage/olive paper grass tufts & tiny meadow wildflowers
 * anchored flush along the bottom-left and bottom-right interior corners, physically
 * overlapping BOTH the characters' feet AND the bottom inner bevel lip of the shadowbox!
 */
const HeroDioramaForegroundGrass: React.FC = React.memo(function HeroDioramaForegroundGrass() {
  if (!HAS_SVG_CORE) return null;
  return (
    <View pointerEvents="none" style={styles.heroForegroundGrass}>
      <Svg width="100%" height={54} viewBox="0 0 320 54" preserveAspectRatio="none">
        {/* Bottom-left layered die-cut bush + grass blades physically overlapping inner bevel lip */}
        <Path
          d="M -6 54 C -4 34, 14 27, 25 34 C 32 22, 50 24, 55 37 C 64 36, 72 44, 70 54 Z"
          fill="#26381A"
          fillOpacity={0.22}
          transform="translate(1.8, -1.8)"
        />
        <Path
          d="M -6 54 C -4 34, 14 27, 25 34 C 32 22, 50 24, 55 37 C 64 36, 72 44, 70 54 Z"
          fill="#527B43"
        />
        <Polygon points="-4,54 2,16 14,40 23,11 33,41 43,21 53,42 61,28 69,54" fill="#689553" />
        <Polygon points="4,54 12,28 21,45 30,24 40,46 49,33 57,54" fill="#84AF69" />
        {/* Tiny meadow wildflower nestled in bottom-left grass */}
        <Circle cx={16} cy={43} r={3.6} fill="#FCF9F2" />
        <Circle cx={16} cy={43} r={1.8} fill="#F5C745" />

        {/* Bottom-right layered die-cut bush + grass blades physically overlapping inner bevel lip */}
        <Path
          d="M 250 54 C 250 43, 258 36, 267 38 C 274 24, 292 22, 300 33 C 310 27, 324 34, 326 54 Z"
          fill="#26381A"
          fillOpacity={0.22}
          transform="translate(-1.8, -1.8)"
        />
        <Path
          d="M 250 54 C 250 43, 258 36, 267 38 C 274 24, 292 22, 300 33 C 310 27, 324 34, 326 54 Z"
          fill="#527B43"
        />
        <Polygon points="251,54 259,28 268,43 279,20 289,42 299,11 309,40 318,17 326,54" fill="#689553" />
        <Polygon points="262,54 271,32 281,46 292,24 302,45 312,29 321,54" fill="#84AF69" />
        {/* Tiny meadow wildflower nestled in bottom-right grass */}
        <Circle cx={302} cy={44} r={3.4} fill="#FCF9F2" />
        <Circle cx={302} cy={44} r={1.7} fill="#F5C745" />
      </Svg>
    </View>
  );
});

/** Unmistakable SOLID FILLED luminous 3D gold 5-point star sticker (zero hollow-star outline illusion). */
const HeroSolidStarIcon: React.FC<{ size?: number }> = React.memo(function HeroSolidStarIcon({
  size = 19,
}) {
  if (!HAS_SVG_CORE) return <CraftIcon name="star" size={size} />;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 28 28">
        {/* Soft warm cast shadow lifting solid star off the honey-gold plate */}
        <Polygon
          points="14,1.8 17.6,9.2 25.8,10.4 19.9,16.1 21.3,24.2 14,20.4 6.7,24.2 8.1,16.1 2.2,10.4 10.4,9.2"
          fill="#5D3B0B"
          fillOpacity={0.34}
          transform="translate(0.5, 1.8)"
        />
        {/* Luminous bright buttercup-gold solid body (NO dark brown outline that reads hollow!) */}
        <Polygon
          points="14,1.8 17.6,9.2 25.8,10.4 19.9,16.1 21.3,24.2 14,20.4 6.7,24.2 8.1,16.1 2.2,10.4 10.4,9.2"
          fill="#FFF482"
          stroke="#C28612"
          strokeWidth={0.9}
          strokeLinejoin="round"
        />
        {/* Warm golden right & bottom facets for plump 3D bevel */}
        <Polygon
          points="14,1.8 17.6,9.2 25.8,10.4 19.9,16.1 21.3,24.2 14,20.4 14,13.6"
          fill="#F5C745"
        />
        <Polygon
          points="14,13.6 19.9,16.1 21.3,24.2 14,20.4"
          fill="#DFA016"
        />
        {/* Crisp white top-left gleam */}
        <Line x1={11.2} y1={10.4} x2={13.4} y2={5.2} stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" />
      </Svg>
    </View>
  );
});

/** Die-cut circular Starfall Summit mountain & shooting-star paper sticker medallion. */
const SummitMedallion: React.FC = React.memo(function SummitMedallion() {
  if (!HAS_SVG_CORE) return null;
  return (
    <PaperSticker borderPx={2.6} showShadow>
      <Svg width={50} height={50} viewBox="0 0 54 54" pointerEvents="none">
        <Circle cx={27} cy={27} r={24} fill="#25364C" stroke={PAPER.stickerWhite} strokeWidth={2.8} />
        {/* Tiny twilight night sky stars */}
        <Circle cx={15} cy={15} r={1.4} fill="#FBF6EA" />
        <Circle cx={24} cy={11} r={1.2} fill="#F9DF7B" />
        <Circle cx={12} cy={23} r={1.1} fill="#FBF6EA" fillOpacity={0.85} />
        {/* Layered 2-tone faceted cut-paper snowy peaks */}
        <Polygon points="7,43 21,18 35,43" fill="#9AC0CC" />
        <Polygon points="21,18 21,43 35,43" fill="#7A9FAD" />
        <Polygon points="21,18 14.5,30 21,26.5 27,30" fill="#FBF8F1" />
        <Polygon points="21,45 34,23 47,45" fill="#769CAA" />
        <Polygon points="34,23 34,45 47,45" fill="#587E8E" />
        <Polygon points="34,23 28.5,32 34,29.5 39.5,32" fill="#FBF8F1" />
        {/* Crisp outer circular die-cut mask rim */}
        <Circle cx={27} cy={27} r={23.2} fill="none" stroke={PAPER.stickerWhite} strokeWidth={2.6} />
        {/* Golden shooting star + curved warm glow trails */}
        <Path d="M 40 12 Q 46 8 51 5" stroke="#FFF2A6" strokeWidth={2.6} strokeLinecap="round" />
        <Path d="M 40 15 Q 46 13 51 11" stroke={PAPER.gold} strokeWidth={1.6} strokeLinecap="round" />
        <Polygon
          points="38,8 40.4,13.5 46,13.5 41.5,17 43.2,22.4 38,19 32.8,22.4 34.5,17 30,13.5 35.6,13.5"
          fill="#FFE066"
          stroke="#9E6E10"
          strokeWidth={0.95}
          strokeLinejoin="round"
        />
      </Svg>
    </PaperSticker>
  );
});

/** Tiny cut-paper 4-point sparkles accenting the right side of the Starfall Summit teal card. */
const SummitCardSparkles: React.FC = React.memo(function SummitCardSparkles() {
  if (!HAS_SVG_CORE) return null;
  return (
    <View pointerEvents="none" style={styles.summitSparkles}>
      <Svg width={24} height={44} viewBox="0 0 26 46">
        <Polygon
          points="14,3 16.8,10.2 24,13 16.8,15.8 14,23 11.2,15.8 4,13 11.2,10.2"
          fill="#FFE47A"
          stroke="#B7851A"
          strokeWidth={0.7}
          strokeLinejoin="round"
        />
        <Polygon
          points="19,28 20.8,32.2 25,34 20.8,35.8 19,40 17.2,35.8 13,34 17.2,32.2"
          fill="#F4C744"
        />
      </Svg>
    </View>
  );
});

/** Tiny bottom-left corner sparkle inside the Starfall Summit teal card. */
const SummitCornerSparkle: React.FC = React.memo(function SummitCornerSparkle() {
  if (!HAS_SVG_CORE) return null;
  return (
    <View pointerEvents="none" style={styles.summitCornerSparkle}>
      <Svg width={14} height={14} viewBox="0 0 16 16">
        <Polygon
          points="8,1 9.8,6.2 15,8 9.8,9.8 8,15 6.2,9.8 1,8 6.2,6.2"
          fill="#F9DF7B"
          fillOpacity={0.92}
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
          styles.modeCardOuterFramed,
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
            { backgroundColor: PAPER_RIM.light },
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
            opacity={isDarkCard ? 0.5 : 0.58}
          />

          {/* Subtle fine 1px inner cardstock saddle-stitch */}
          <View
            pointerEvents="none"
            style={[
              styles.modeCardSubtleStitch,
              {
                borderColor: isDarkCard
                  ? 'rgba(246, 237, 220, 0.22)'
                  : 'rgba(184, 157, 122, 0.36)',
              },
            ]}
          />

          {variant === 'spire' && <SummitCornerSparkle />}

          {/* Left die-cut sticker medallion */}
          <View style={styles.modeMedallionSlot}>
            {variant === 'spire' ? (
              <SummitMedallion />
            ) : variant === 'freeplay' ? (
              <CraftIcon name="target" size={44} sticker />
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
  const { width: winW, height: winH } = useWindowDimensions();
  const isNarrow = winW < 365;
  const isShort = winH <= 600;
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
      <PaperTextureLayer tone="cream" opacity={0.28} blendMode="multiply" borderRadius={12} />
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
      {'subtitlePrefix' in adventure && adventure.subtitlePrefix ? (
        <View style={styles.heroSubtitleRow}>
          <Text style={styles.srOnlyText}>
            {`${adventure.subtitlePrefix}   ★ ${adventure.stars}`}
          </Text>
          <Text
            accessible={false}
            importantForAccessibility="no"
            style={[styles.heroSubtitle, WEB_TEXT_PRETTY]}
            numberOfLines={2}
          >
            {adventure.subtitlePrefix}
          </Text>
          <View style={styles.heroStarGroup} accessible={false} importantForAccessibility="no-hide-descendants">
            <HeroSolidStarIcon size={18} />
            <Text style={styles.heroSubtitleCount}>{adventure.stars}</Text>
          </View>
        </View>
      ) : (
        <Text style={[styles.heroSubtitle, WEB_TEXT_PRETTY]} numberOfLines={2}>
          {adventure.subtitle}
        </Text>
      )}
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
        contentContainerStyle={[styles.content, isShort && styles.contentShort]}
        showsVerticalScrollIndicator={false}
      >
        {/* Cut-paper clouds, pines, stitched sage hills & white paper daisies */}
        <HomePaperScenery />

        {/* Single-Row Top Perimeter Bar: thick double-bevel kraft/gold craft tiles */}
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
                  PAPER_SHADOW.md,
                  pressed && styles.menuButtonPressed,
                  WEB_POINTER,
                ]}
              >
                <View pointerEvents="none" style={styles.utilityTileCatchlight} />
                <View style={styles.utilityTileInner}>
                  <CraftIcon name="trophy" size={26} />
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
                  PAPER_SHADOW.md,
                  pressed && styles.menuButtonPressed,
                  WEB_POINTER,
                ]}
              >
                <View pointerEvents="none" style={styles.utilityTileCatchlight} />
                <View style={styles.utilityTileInner}>
                  <CraftIcon name="book" size={26} />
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
              <CraftIcon name="music-note" size={14} />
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
                PAPER_SHADOW.md,
                pressed && styles.menuButtonPressed,
                WEB_POINTER,
              ]}
            >
              <View pointerEvents="none" style={styles.utilityTileCatchlight} />
              <View style={styles.utilityTileInner}>
                <CraftIcon name="jester" size={26} />
              </View>
              {mascotEquippedCount > 0 && (
                <View style={[styles.styleCountDot, PAPER_SHADOW.sm]}>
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
                PAPER_SHADOW.md,
                pressed && styles.menuButtonPressed,
                WEB_POINTER,
              ]}
            >
              <View pointerEvents="none" style={styles.utilityTileCatchlight} />
              <View style={styles.utilityTileInner}>
                <CraftIcon name="gear" size={26} />
              </View>
            </Pressable>
          </View>
        </View>

        {/* Center Extruded Cut-Paper TRIOEVO Logo + Arched Swallowtail Subtitle Ribbon */}
        <Animated.View style={[styles.titleSection, titleStyle]}>
          <View style={styles.logoFrame} accessibilityLabel="TrioEvo">
            <LogoSparkles />
            <PaperTitle
              segments={TITLE_SEGMENTS}
              size={isShort ? 34 : isNarrow ? 41 : 49}
              outlineColor={PAPER.stickerWhite}
              extrudeColor="#8E6A43"
              outlineWidth={isShort ? 4 : isNarrow ? 4.8 : 5.8}
              extrudeDepth={isShort ? 3.8 : 5.2}
              textStyle={styles.logoPaperText}
            />
          </View>

          <PaperRibbon
            tone="cream"
            arched
            foldedTails
            size="md"
            style={styles.subtitleRibbon}
          >
            <Text
              style={[
                styles.pitch,
                isNarrow && styles.pitchNarrow,
                Platform.OS === 'web' ? ({ whiteSpace: 'nowrap' } as unknown as TextStyle) : null,
              ]}
              testID="menu-pitch"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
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
                innerWallColor="#A88454"
                backdropColor="#EAE0C9"
                stageHeight={isShort ? 88 : 148}
                radius={20}
                bevelDepth={isShort ? 8 : 11}
                style={styles.heroShadowboxClip}
                footer={heroFooter}
              >
              {/* Recessed miniature cut-paper meadow diorama stage filling edge-to-edge */}
              <View style={[styles.heroStage, isShort && styles.heroStageShort]} testID="menu-hero-stage">
                <HeroDioramaBackdrop />

                <Pressable
                  testID="main-menu-mascot-tap"
                  onPress={handleMascotTap}
                  accessibilityRole="button"
                  accessibilityLabel={`Cheer ${mascotCharacter.name} and preview next companion`}
                  style={[styles.heroAvatarBadge, WEB_POINTER]}
                >
                  <View pointerEvents="none" style={styles.heroStandeeShadow} />
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      {
                        position: 'absolute',
                        width: 96,
                        height: 96,
                        borderRadius: 48,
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
                        size={96}
                        mood="idle"
                        animate={false}
                        lightweight
                        paperCutout
                        showStandeeBase={false}
                        testID="main-menu-mascot-prev"
                      />
                    </Animated.View>
                  )}
                  <Animated.View style={mascotWrapStyle}>
                    <FighterAvatar
                      key={mascotCharacter.name}
                      character={mascotCharacter}
                      size={96}
                      mood={heroPressed ? 'anticipation' : 'idle'}
                      reaction={mascotReaction}
                      paperCutout
                      showStandeeBase={false}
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
                    <CraftIcon name="swords" size={48} sticker />
                  </View>

                  <View style={styles.heroFoeBadge} testID="menu-frontier-foe">
                    <View pointerEvents="none" style={styles.heroFoeShadow} />
                    <LivingBreath seedKey={`menu-foe-${adventure.frontierFoe.name}`} size={76} amplitude={0.036}>
                      <EnemyAvatar
                        enemy={adventure.frontierFoe}
                        size={76}
                        mood="idle"
                        animate={false}
                        lightweight
                        paperCutout
                        showStandeeBase={false}
                      />
                    </LivingBreath>
                  </View>
                </Pressable>

                {/* Layered foreground cut-paper grass tufts overlapping bottom-left & bottom-right corners */}
                <HeroDioramaForegroundGrass />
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
  contentShort: {
    paddingVertical: 6,
    gap: 6,
  },
  sceneryBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 430,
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
    gap: 10,
  },
  utilityRightGroup: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: 10,
  },
  utilityTile: {
    position: 'relative',
    width: 48,
    height: 48,
    borderRadius: 13,
    padding: 3.5,
    backgroundColor: '#DECBA9',
    borderWidth: 1.5,
    borderTopColor: '#EFE4CE',
    borderLeftColor: '#CEB48C',
    borderRightColor: '#B5966C',
    borderBottomWidth: 3.8,
    borderBottomColor: '#8F714B',
  },
  utilityTileCatchlight: {
    position: 'absolute',
    top: 0.5,
    left: 8,
    right: 8,
    height: 1.4,
    backgroundColor: 'rgba(255, 253, 245, 0.78)',
    borderRadius: 1,
    zIndex: 3,
  },
  utilityTileInner: {
    flex: 1,
    borderRadius: 9,
    backgroundColor: '#F6EDDC',
    borderWidth: 1.4,
    borderTopColor: '#A88A62',
    borderLeftColor: '#B89B73',
    borderRightColor: '#D4BE9B',
    borderBottomColor: '#E5D5B8',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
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
    letterSpacing: 1.5,
  },
  subtitleRibbon: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 382,
    marginTop: -2,
  },
  pitch: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
    color: PAPER.ink,
    textAlign: 'center',
    letterSpacing: 0.05,
    flexShrink: 1,
  },
  pitchNarrow: {
    fontSize: 10.8,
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
    margin: -9,
    minHeight: 146,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 10,
    gap: 6,
    borderRadius: 4,
    overflow: 'hidden',
  },
  heroStageShort: {
    minHeight: 88,
    paddingTop: 6,
    paddingBottom: 4,
  },
  heroForegroundGrass: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 52,
    zIndex: 8,
  },
  heroStageRight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    minHeight: 96,
    gap: 6,
    zIndex: 4,
  },
  heroAvatarBadge: {
    position: 'relative',
    width: 96,
    minHeight: 98,
    alignItems: 'center',
    justifyContent: 'flex-end',
    zIndex: 4,
  },
  heroStandeeShadow: {
    position: 'absolute',
    bottom: 1,
    width: 66,
    height: 11,
    borderRadius: 33,
    backgroundColor: 'rgba(42, 30, 18, 0.24)',
    zIndex: 0,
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
    marginBottom: 8,
  },
  heroFoeBadge: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'flex-end',
    width: 96,
    minHeight: 92,
  },
  heroFoeShadow: {
    position: 'absolute',
    bottom: 2,
    width: 56,
    height: 10,
    borderRadius: 28,
    backgroundColor: 'rgba(42, 30, 18, 0.24)',
    zIndex: 0,
  },
  heroFooterPlaque: {
    position: 'relative',
    backgroundColor: PAPER.gold,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: '#B8831E',
    borderBottomWidth: 3.5,
    borderBottomColor: '#9E6C16',
    paddingHorizontal: 14,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    overflow: 'hidden',
  },
  heroFooterCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.6,
    backgroundColor: 'rgba(255, 250, 232, 0.72)',
    zIndex: 3,
  },
  heroFooterStitch: {
    position: 'absolute',
    top: 3.5,
    right: 3.5,
    bottom: 3.5,
    left: 3.5,
    borderRadius: 9,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(157, 110, 34, 0.52)',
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
    fontSize: 26,
    fontWeight: '900',
    color: '#472E16',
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
  heroSubtitleRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
    zIndex: 4,
    maxWidth: '100%',
  },
  heroStarGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  srOnlyText: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    overflow: 'hidden',
    flexShrink: 1,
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
  heroSubtitleCount: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '900',
    color: '#4E341B',
    flexShrink: 1,
  },
  secondaryShelf: {
    gap: 10,
  },
  expandedModesStack: {
    gap: 11,
  },
  modeCardOuter: {
    position: 'relative',
    borderRadius: 17,
  },
  modeCardOuterFramed: {
    backgroundColor: PAPER.cream,
    padding: 4.5,
    borderWidth: 1.25,
    borderColor: '#E3D5BC',
    borderBottomWidth: 3.5,
    borderBottomColor: '#C5B190',
  },
  modeCardTopRim: {
    position: 'absolute',
    top: 0,
    left: 10,
    right: 10,
    height: 1.4,
    zIndex: 8,
  },
  modeCardInner: {
    position: 'relative',
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 11,
    gap: 11,
    overflow: 'hidden',
  },
  spireInner: {
    backgroundColor: '#255B60',
    borderRadius: 12.5,
    borderWidth: 1,
    borderColor: '#194247',
  },
  prismInner: {
    backgroundColor: '#193D3B',
    borderRadius: 12.5,
    borderWidth: 1,
    borderColor: '#102A28',
  },
  freeplayInner: {
    backgroundColor: '#EFE6D5',
    borderRadius: 12.5,
    borderWidth: 1,
    borderColor: '#D9C8AD',
  },
  modeCardSubtleStitch: {
    position: 'absolute',
    top: 3.5,
    right: 3.5,
    bottom: 3.5,
    left: 3.5,
    borderRadius: 9,
    borderWidth: 1,
    borderStyle: 'dashed',
    zIndex: 3,
  },
  summitCornerSparkle: {
    position: 'absolute',
    left: 8,
    bottom: 6,
    zIndex: 4,
  },
  modeMedallionSlot: {
    width: 50,
    height: 50,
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
