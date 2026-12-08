import React, { useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {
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
import { PAPER } from '@/utils/colors';
import { PaperTextureLayer } from '@/utils/paperTextures';

export interface TheaterCurtainProps {
  /** Main content rendered inside the navy spotlight theater. */
  children?: React.ReactNode;
  /** Optional hero standee or prize perched centered on top of the 2-tier scalloped golden pedestal. */
  stageContent?: React.ReactNode;
  /** Render the 2-tier scalloped golden cardstock pedestal beneath `stageContent`. Defaults to `true`. */
  showPedestal?: boolean;
  /** Pedestal width in px. Defaults to `230`. */
  pedestalWidth?: number;
  /** Render the warm overhead stage cone spotlight. Defaults to `true`. */
  showSpotlight?: boolean;
  /** Render hanging gold paper stars & floating sparkle diamonds. Defaults to `true`. */
  showStars?: boolean;
  /** Curtain drape thickness (`'full'` for full-screen reveals, `'compact'` for modals). Defaults to `'full'`. */
  curtainIntensity?: 'full' | 'compact';
  /** Render seamless navy paper grain texture on the backdrop. Defaults to `true`. */
  textured?: boolean;
  /** Optional custom seamless navy texture overlay. */
  textureOverlay?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const STAR_POINTS = (cx: number, cy: number, rOuter: number, rInner: number): string => {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? rOuter : rInner;
    pts.push(`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`);
  }
  return pts.join(' ');
};

const DIAMOND_POINTS = (cx: number, cy: number, r: number): string =>
  `${cx},${cy - r} ${cx + r * 0.45},${cy - r * 0.45} ${cx + r},${cy} ${cx + r * 0.45},${cy + r * 0.45} ${cx},${cy + r} ${cx - r * 0.45},${cy + r * 0.45} ${cx - r},${cy} ${cx - r * 0.45},${cy - r * 0.45}`;

/**
 * 2-tier scalloped golden cardstock pedestal with embossed stars & warm shadow
 * (exported independently so callers can also place it inside custom layouts).
 */
export const TheaterPedestal: React.FC<{
  width?: number;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}> = ({ width = 230, children, style, testID }) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const hasGradient = Boolean(Defs && LinearGradient && Stop);
  const h = Math.round(width * 0.42);
  const cx = width / 2;

  const topRx = width * 0.37;
  const topRy = h * 0.21;
  const topCy = h * 0.30;
  const tier1H = h * 0.16;

  const botRx = width * 0.46;
  const botRy = h * 0.25;
  const botCy = topCy + tier1H + h * 0.08;
  const tier2H = h * 0.18;

  const starAngles = [0.22, 0.36, 0.5, 0.64, 0.78];

  // Scalloped drape along lower tier front rim
  const scallopCount = 11;
  const scallopPts: string[] = [];
  for (let i = 0; i < scallopCount; i++) {
    const t0 = 0.04 + (i / scallopCount) * 0.92;
    const t1 = 0.04 + ((i + 1) / scallopCount) * 0.92;
    const tm = (t0 + t1) / 2;
    const a0 = Math.PI * t0;
    const a1 = Math.PI * t1;
    const am = Math.PI * tm;
    const x0 = cx - Math.cos(a0) * botRx;
    const y0 = botCy + Math.sin(a0) * botRy + 2;
    const x1 = cx - Math.cos(a1) * botRx;
    const y1 = botCy + Math.sin(a1) * botRy + 2;
    const xm = cx - Math.cos(am) * (botRx + 1);
    const ym = botCy + Math.sin(am) * (botRy + 1) + tier2H * 0.72;
    if (i === 0) scallopPts.push(`M ${x0.toFixed(1)} ${y0.toFixed(1)}`);
    scallopPts.push(`Q ${xm.toFixed(1)} ${ym.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`);
  }

  return (
    <View testID={testID} style={[styles.pedestalHost, { width, minHeight: h }, style]}>
      <Svg width={width} height={h} viewBox={`0 0 ${width} ${h}`}>
        {hasGradient && (
          <Defs>
            <LinearGradient id={`tp-gold-${safeId}`} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#B8871B" />
              <Stop offset="0.3" stopColor={PAPER.goldLight} />
              <Stop offset="0.55" stopColor={PAPER.gold} />
              <Stop offset="0.82" stopColor="#D7A72C" />
              <Stop offset="1" stopColor="#9C6F13" />
            </LinearGradient>
            <LinearGradient id={`tp-top-${safeId}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFF2B3" />
              <Stop offset="1" stopColor={PAPER.gold} />
            </LinearGradient>
          </Defs>
        )}

        {/* Ground cast shadow */}
        <Ellipse
          cx={cx}
          cy={botCy + tier2H + 4}
          rx={botRx * 1.04}
          ry={botRy * 0.92}
          fill="#0B131B"
          fillOpacity={0.55}
        />

        {/* Lower tier cylinder wall */}
        <Path
          d={`M ${cx - botRx} ${botCy} L ${cx - botRx} ${botCy + tier2H} A ${botRx} ${botRy} 0 0 0 ${cx + botRx} ${botCy + tier2H} L ${cx + botRx} ${botCy} Z`}
          fill={hasGradient ? `url(#tp-gold-${safeId})` : PAPER.goldDark}
          stroke={PAPER.goldEdge}
          strokeWidth={1.3}
        />

        {/* Scalloped trim around lower tier */}
        <Path
          d={scallopPts.join(' ')}
          fill="none"
          stroke="#FFF2B8"
          strokeOpacity={0.75}
          strokeWidth={1.6}
        />

        {/* Lower tier top ellipse */}
        <Ellipse
          cx={cx}
          cy={botCy}
          rx={botRx}
          ry={botRy}
          fill={PAPER.gold}
          stroke={PAPER.goldEdge}
          strokeWidth={1.4}
        />
        <Ellipse
          cx={cx}
          cy={botCy}
          rx={botRx - 5}
          ry={Math.max(4, botRy - 3)}
          fill="none"
          stroke={PAPER.stitchDark}
          strokeWidth={1.1}
          strokeDasharray="4 3"
        />

        {/* Upper tier cylinder wall */}
        <Path
          d={`M ${cx - topRx} ${topCy} L ${cx - topRx} ${topCy + tier1H} A ${topRx} ${topRy} 0 0 0 ${cx + topRx} ${topCy + tier1H} L ${cx + topRx} ${topCy} Z`}
          fill={hasGradient ? `url(#tp-gold-${safeId})` : PAPER.goldDark}
          stroke={PAPER.goldEdge}
          strokeWidth={1.3}
        />

        {/* Embossed paper stars along upper tier rim */}
        {starAngles.map((t, idx) => {
          const ang = Math.PI * t;
          const sx = cx - Math.cos(ang) * (topRx * 0.88);
          const sy = topCy + Math.sin(ang) * topRy + tier1H * 0.54;
          return (
            <Polygon
              key={idx}
              points={STAR_POINTS(sx, sy, 4.6, 2.1)}
              fill="#FFF3BA"
              stroke={PAPER.goldEdge}
              strokeWidth={0.7}
            />
          );
        })}

        {/* Upper tier glossy matte gold top surface */}
        <Ellipse
          cx={cx}
          cy={topCy}
          rx={topRx}
          ry={topRy}
          fill={hasGradient ? `url(#tp-top-${safeId})` : PAPER.goldLight}
          stroke={PAPER.goldEdge}
          strokeWidth={1.4}
        />
        <Ellipse
          cx={cx}
          cy={topCy}
          rx={Math.max(8, topRx - 7)}
          ry={Math.max(4, topRy - 3.5)}
          fill="none"
          stroke="#FFF8D6"
          strokeOpacity={0.8}
          strokeWidth={1.2}
          strokeDasharray="4 3"
        />
      </Svg>

      {children ? (
        <View style={[styles.pedestalContent, { bottom: Math.round(h * 0.52) }]}>
          {children}
        </View>
      ) : null}
    </View>
  );
};

/**
 * Deep-navy construction-paper theater stage backdrop with layered pleated
 * gold-trimmed curtains, scalloped top valance, hanging paper stars, warm cone
 * spotlight, and optional 2-tier scalloped golden cardstock pedestal.
 */
export const TheaterCurtain: React.FC<TheaterCurtainProps> = ({
  children,
  stageContent,
  showPedestal = true,
  pedestalWidth = 230,
  showSpotlight = true,
  showStars = true,
  curtainIntensity = 'full',
  textured = true,
  textureOverlay,
  style,
  testID,
}) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const hasGradient = Boolean(Defs && LinearGradient && Stop);
  const drapeW = curtainIntensity === 'full' ? 68 : 42;

  return (
    <View testID={testID} style={[styles.backdrop, style]}>
      {textureOverlay ?? (textured ? <PaperTextureLayer tone="navy" opacity={0.82} /> : null)}

      {/* Full-bleed decorative paper theater SVG backdrop (non-interactive) */}
      <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
        <Svg width="100%" height="100%" viewBox="0 0 360 640" preserveAspectRatio="none">
          {hasGradient && (
            <Defs>
              {/* Overhead warm theater spotlight cone */}
              <LinearGradient id={`tc-spot-${safeId}`} x1="0.5" y1="0" x2="0.5" y2="1">
                <Stop offset="0" stopColor="#FFE8A6" stopOpacity="0.42" />
                <Stop offset="0.42" stopColor="#F9DF7B" stopOpacity="0.18" />
                <Stop offset="0.82" stopColor="#F2C744" stopOpacity="0.04" />
                <Stop offset="1" stopColor="#1E2C3A" stopOpacity="0" />
              </LinearGradient>

              {/* Left curtain paper pleats */}
              <LinearGradient id={`tc-drape-l-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#172330" />
                <Stop offset="0.38" stopColor="#283B4F" />
                <Stop offset="0.68" stopColor="#1B2A39" />
                <Stop offset="1" stopColor="#2E4359" />
              </LinearGradient>

              {/* Right curtain paper pleats */}
              <LinearGradient id={`tc-drape-r-${safeId}`} x1="1" y1="0" x2="0" y2="0">
                <Stop offset="0" stopColor="#172330" />
                <Stop offset="0.38" stopColor="#283B4F" />
                <Stop offset="0.68" stopColor="#1B2A39" />
                <Stop offset="1" stopColor="#2E4359" />
              </LinearGradient>
            </Defs>
          )}

          {/* Warm theater spotlight beam */}
          {showSpotlight && (
            <Polygon
              points="135,0 225,0 325,490 35,490"
              fill={hasGradient ? `url(#tc-spot-${safeId})` : '#FFE8A6'}
              fillOpacity={hasGradient ? 1 : 0.14}
            />
          )}

          {/* Warm wooden stage floor band near mid-bottom */}
          <Rect x="0" y="395" width="360" height="65" fill="#5A4430" fillOpacity={0.28} />
          <Path
            d="M 0 438 Q 180 486 360 438 L 360 640 L 0 640 Z"
            fill={PAPER.navy}
            stroke={PAPER.goldDark}
            strokeOpacity={0.55}
            strokeWidth={2}
          />

          {/* Left layered pleated paper drape */}
          <G>
            <Path
              d={`M 0 0 L ${drapeW + 10} 0 Q ${drapeW - 2} 145 ${drapeW * 0.42} 255 Q ${drapeW * 0.72} 345 ${drapeW * 0.56} 445 L 0 445 Z`}
              fill="#0E1720"
              fillOpacity={0.42}
              transform="translate(5, 4)"
            />
            <Path
              d={`M 0 0 L ${drapeW + 8} 0 Q ${drapeW - 4} 145 ${drapeW * 0.4} 255 Q ${drapeW * 0.7} 345 ${drapeW * 0.54} 442 L 0 442 Z`}
              fill={hasGradient ? `url(#tc-drape-l-${safeId})` : '#243648'}
            />
            {/* Gold outer ribbon edge on left curtain */}
            <Path
              d={`M ${drapeW + 6} 0 Q ${drapeW - 6} 145 ${drapeW * 0.39} 255 Q ${drapeW * 0.69} 345 ${drapeW * 0.52} 442`}
              fill="none"
              stroke={PAPER.goldDark}
              strokeWidth={4}
            />
            {/* Gold tie-back sash */}
            <Path
              d={`M 0 245 Q ${drapeW * 0.25} 262 ${drapeW * 0.45} 254 L ${drapeW * 0.44} 268 Q ${drapeW * 0.22} 274 0 258 Z`}
              fill={PAPER.gold}
              stroke={PAPER.goldEdge}
              strokeWidth={1.2}
            />
          </G>

          {/* Right layered pleated paper drape */}
          <G>
            <Path
              d={`M 360 0 L ${360 - (drapeW + 10)} 0 Q ${360 - (drapeW - 2)} 145 ${360 - drapeW * 0.42} 255 Q ${360 - drapeW * 0.72} 345 ${360 - drapeW * 0.56} 445 L 360 445 Z`}
              fill="#0E1720"
              fillOpacity={0.42}
              transform="translate(-5, 4)"
            />
            <Path
              d={`M 360 0 L ${360 - (drapeW + 8)} 0 Q ${360 - (drapeW - 4)} 145 ${360 - drapeW * 0.4} 255 Q ${360 - drapeW * 0.7} 345 ${360 - drapeW * 0.54} 442 L 360 442 Z`}
              fill={hasGradient ? `url(#tc-drape-r-${safeId})` : '#243648'}
            />
            {/* Gold outer ribbon edge on right curtain */}
            <Path
              d={`M ${360 - (drapeW + 6)} 0 Q ${360 - (drapeW - 6)} 145 ${360 - drapeW * 0.39} 255 Q ${360 - drapeW * 0.69} 345 ${360 - drapeW * 0.52} 442`}
              fill="none"
              stroke={PAPER.goldDark}
              strokeWidth={4}
            />
            {/* Gold tie-back sash */}
            <Path
              d={`M 360 245 Q ${360 - drapeW * 0.25} 262 ${360 - drapeW * 0.45} 254 L ${360 - drapeW * 0.44} 268 Q ${360 - drapeW * 0.22} 274 360 258 Z`}
              fill={PAPER.gold}
              stroke={PAPER.goldEdge}
              strokeWidth={1.2}
            />
          </G>

          {/* Top scalloped construction-paper valance swags */}
          <G>
            <Path
              d="M 0 0 L 125 0 Q 65 62 0 56 Z"
              fill="#223446"
              stroke={PAPER.goldDark}
              strokeWidth={3.5}
            />
            <Path
              d="M 360 0 L 235 0 Q 295 62 360 56 Z"
              fill="#223446"
              stroke={PAPER.goldDark}
              strokeWidth={3.5}
            />
            <Path
              d="M 92 0 L 268 0 Q 180 74 92 0 Z"
              fill="#283D52"
              stroke={PAPER.goldDark}
              strokeWidth={3.5}
            />
          </G>

          {/* Hanging paper cutout stars on thin golden strings + sparkles */}
          {showStars && (
            <G>
              {/* Left hanging stars */}
              <Line x1="28" y1="46" x2="28" y2="152" stroke={PAPER.goldLight} strokeOpacity={0.65} strokeWidth={1.1} />
              <Polygon
                points={STAR_POINTS(28, 158, 13, 5.8)}
                fill={PAPER.gold}
                stroke={PAPER.goldEdge}
                strokeWidth={1.1}
              />
              <Line x1="78" y1="32" x2="78" y2="86" stroke={PAPER.goldLight} strokeOpacity={0.6} strokeWidth={1} />
              <Polygon
                points={STAR_POINTS(78, 92, 10, 4.4)}
                fill={PAPER.goldLight}
                stroke={PAPER.goldEdge}
                strokeWidth={1}
              />

              {/* Right hanging star */}
              <Line x1="332" y1="44" x2="332" y2="112" stroke={PAPER.goldLight} strokeOpacity={0.65} strokeWidth={1.1} />
              <Polygon
                points={STAR_POINTS(332, 118, 12, 5.2)}
                fill={PAPER.gold}
                stroke={PAPER.goldEdge}
                strokeWidth={1.1}
              />

              {/* Floating paper-cut 4-point sparkles */}
              <Polygon points={DIAMOND_POINTS(118, 224, 7)} fill={PAPER.goldLight} />
              <Polygon points={DIAMOND_POINTS(252, 206, 8)} fill={PAPER.goldLight} />
              <Polygon points={DIAMOND_POINTS(272, 294, 6.5)} fill={PAPER.gold} />
              <Polygon points={DIAMOND_POINTS(92, 312, 6)} fill={PAPER.gold} />
            </G>
          )}
        </Svg>
      </View>

      {/* Foreground interactive content */}
      <View style={styles.foreground}>
        {children}
        {showPedestal && stageContent !== undefined ? (
          <View style={styles.pedestalSlot}>
            <TheaterPedestal width={pedestalWidth}>{stageContent}</TheaterPedestal>
          </View>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    position: 'relative',
    backgroundColor: PAPER.navy,
    overflow: 'hidden',
  },
  foreground: {
    position: 'relative',
    zIndex: 2,
    flex: 1,
  },
  pedestalSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
  pedestalHost: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  pedestalContent: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'flex-end',
    zIndex: 4,
  },
});

export default TheaterCurtain;
