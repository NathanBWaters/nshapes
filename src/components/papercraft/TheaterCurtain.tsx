import React, { useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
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
  /** Render the ultra-soft feathered warm radial theater spotlight glow. Defaults to `true`. */
  showSpotlight?: boolean;
  /** Render hanging gold paper stars, delicate falling gold foil diamonds & 4-point sparkles. Defaults to `true`. */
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

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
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
  `${cx},${cy - r} ${cx + r * 0.34},${cy - r * 0.34} ${cx + r},${cy} ${cx + r * 0.34},${cy + r * 0.34} ${cx},${cy + r} ${cx - r * 0.34},${cy + r * 0.34} ${cx - r},${cy} ${cx - r * 0.34},${cy - r * 0.34}`;

/** Builds a continuous scalloped trim path along a quadratic Bezier edge. */
function buildScallopedEdge(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  count: number,
  bulge: number
): string {
  const pts: string[] = [];
  const sample = (t: number) => {
    const mt = 1 - t;
    return {
      x: mt * mt * x0 + 2 * mt * t * cx + t * t * x1,
      y: mt * mt * y0 + 2 * mt * t * cy + t * t * y1,
    };
  };
  for (let i = 0; i < count; i++) {
    const t0 = i / count;
    const t1 = (i + 1) / count;
    const tm = (t0 + t1) / 2;
    const p0 = sample(t0);
    const p1 = sample(t1);
    const pm = sample(tm);
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.max(0.001, Math.hypot(dx, dy));
    const nx = (-dy / len) * bulge;
    const ny = (dx / len) * bulge;
    if (i === 0) pts.push(`M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)}`);
    pts.push(
      `Q ${(pm.x + nx).toFixed(1)} ${(pm.y + ny).toFixed(1)} ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`
    );
  }
  return pts.join(' ');
}

/** Generates delicate hanging golden tassel fringe strands along a curved bottom curtain hem. */
function buildFringeStrands(
  xStart: number,
  xEnd: number,
  baseY: number,
  curveDip: number,
  count: number,
  fringeLen: number
): readonly { x: number; y0: number; y1: number; alt: boolean }[] {
  const strands: { x: number; y0: number; y1: number; alt: boolean }[] = [];
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const x = xStart + (xEnd - xStart) * t;
    const arch = 4 * t * (1 - t) * curveDip;
    const y0 = baseY + arch;
    const len = fringeLen + (i % 2 === 0 ? 1.5 : -0.6);
    strands.push({ x, y0, y1: y0 + len, alt: i % 2 === 0 });
  }
  return strands;
}

/**
 * 2-tier scalloped metallic gold-to-bronze cardstock pedestal with cylindrical
 * shading, filled scalloped paper apron, embossed 3D stars, stitched top rim,
 * and centered dark-bronze contact shadow grounding the hero standee.
 */
export const TheaterPedestal: React.FC<{
  width?: number;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}> = ({ width = 230, children, style, testID }) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const hasSvg = isSvgEl(Svg);
  const hasGradient = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);
  const hasRadial = isSvgEl(Defs) && isSvgEl(RadialGradient) && isSvgEl(Stop);
  const hasEllipse = isSvgEl(Ellipse);
  const hasPath = isSvgEl(Path);
  const hasPolygon = isSvgEl(Polygon);

  const h = Math.round(width * 0.44);
  const cx = width / 2;

  const topRx = width * 0.37;
  const topRy = h * 0.2;
  const topCy = h * 0.28;
  const tier1H = h * 0.17;

  const botRx = width * 0.46;
  const botRy = h * 0.24;
  const botCy = topCy + tier1H + h * 0.08;
  const tier2H = h * 0.19;

  const starAngles = [0.18, 0.34, 0.5, 0.66, 0.82];

  const scallopCount = 10;
  const scallopPaths: string[] = [];
  for (let i = 0; i < scallopCount; i++) {
    const t0 = 0.03 + (i / scallopCount) * 0.94;
    const t1 = 0.03 + ((i + 1) / scallopCount) * 0.94;
    const tm = (t0 + t1) / 2;
    const a0 = Math.PI * t0;
    const a1 = Math.PI * t1;
    const am = Math.PI * tm;
    const x0 = cx - Math.cos(a0) * botRx;
    const y0 = botCy + Math.sin(a0) * botRy + 1.5;
    const x1 = cx - Math.cos(a1) * botRx;
    const y1 = botCy + Math.sin(a1) * botRy + 1.5;
    const xm = cx - Math.cos(am) * (botRx + 1.5);
    const ym = botCy + Math.sin(am) * (botRy + 1.5) + tier2H * 0.95;
    scallopPaths.push(
      `M ${x0.toFixed(1)} ${y0.toFixed(1)} Q ${xm.toFixed(1)} ${ym.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)} Z`
    );
  }

  return (
    <View testID={testID} style={[styles.pedestalHost, { width, minHeight: h }, style]}>
      {hasSvg && (
        <Svg width={width} height={h} viewBox={`0 0 ${width} ${h}`}>
          {hasGradient && (
            <Defs>
              <LinearGradient id={`tp-gold-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#724B0E" />
                <Stop offset="0.18" stopColor="#C89224" />
                <Stop offset="0.38" stopColor="#FBE184" />
                <Stop offset="0.58" stopColor="#DFAA30" />
                <Stop offset="0.82" stopColor="#A67216" />
                <Stop offset="1" stopColor="#65410A" />
              </LinearGradient>
              <LinearGradient id={`tp-top-${safeId}`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#FFF5BE" />
                <Stop offset="0.52" stopColor="#F2CA5A" />
                <Stop offset="1" stopColor="#CA9322" />
              </LinearGradient>
              {hasRadial && (
                <RadialGradient id={`tp-contact-${safeId}`} cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor="#4A2E07" stopOpacity="0.44" />
                  <Stop offset="0.6" stopColor="#6B440C" stopOpacity="0.22" />
                  <Stop offset="1" stopColor="#6B440C" stopOpacity="0" />
                </RadialGradient>
              )}
            </Defs>
          )}

          {hasEllipse && (
            <>
              <Ellipse
                cx={cx}
                cy={botCy + tier2H + 4.5}
                rx={botRx * 1.12}
                ry={botRy * 0.96}
                fill="#1D1207"
                fillOpacity={0.38}
              />
              <Ellipse
                cx={cx}
                cy={botCy + tier2H + 2.4}
                rx={botRx * 1.02}
                ry={botRy * 0.88}
                fill="#180F06"
                fillOpacity={0.55}
              />
            </>
          )}

          {hasPath && (
            <Path
              d={`M ${cx - botRx} ${botCy} L ${cx - botRx} ${botCy + tier2H} A ${botRx} ${botRy} 0 0 0 ${cx + botRx} ${botCy + tier2H} L ${cx + botRx} ${botCy} Z`}
              fill={hasGradient ? `url(#tp-gold-${safeId})` : '#B8831C'}
              stroke="#6F490E"
              strokeWidth={1.35}
            />
          )}

          {hasPath &&
            scallopPaths.map((d, idx) => (
              <React.Fragment key={idx}>
                <Path d={d} fill="#4D3108" fillOpacity={0.28} transform="translate(0, 1.5)" />
                <Path
                  d={d}
                  fill={idx % 2 === 0 ? '#E5B43C' : '#CFA028'}
                  stroke="#FFF1B0"
                  strokeOpacity={0.78}
                  strokeWidth={1}
                />
              </React.Fragment>
            ))}

          {hasEllipse && (
            <>
              <Ellipse
                cx={cx}
                cy={botCy}
                rx={botRx}
                ry={botRy}
                fill="#E3B13A"
                stroke="#7B5210"
                strokeWidth={1.4}
              />
              <Ellipse
                cx={cx}
                cy={botCy}
                rx={botRx - 5}
                ry={Math.max(4, botRy - 3)}
                fill="none"
                stroke="#8C6014"
                strokeWidth={1.1}
                strokeDasharray="4 3"
              />
            </>
          )}

          {hasPath && (
            <Path
              d={`M ${cx - topRx} ${topCy} L ${cx - topRx} ${topCy + tier1H} A ${topRx} ${topRy} 0 0 0 ${cx + topRx} ${topCy + tier1H} L ${cx + topRx} ${topCy} Z`}
              fill={hasGradient ? `url(#tp-gold-${safeId})` : '#B8831C'}
              stroke="#6F490E"
              strokeWidth={1.35}
            />
          )}

          {hasPolygon &&
            starAngles.map((t, idx) => {
              const ang = Math.PI * t;
              const sx = cx - Math.cos(ang) * (topRx * 0.88);
              const sy = topCy + Math.sin(ang) * topRy + tier1H * 0.54;
              return (
                <React.Fragment key={idx}>
                  <Polygon
                    points={STAR_POINTS(sx, sy + 1.1, 5.1, 2.3)}
                    fill="#5C3B09"
                    fillOpacity={0.48}
                  />
                  <Polygon
                    points={STAR_POINTS(sx, sy, 4.9, 2.2)}
                    fill="#FFF2B0"
                    stroke="#8A5E14"
                    strokeWidth={0.75}
                  />
                </React.Fragment>
              );
            })}

          {hasEllipse && (
            <>
              <Ellipse
                cx={cx}
                cy={topCy}
                rx={topRx}
                ry={topRy}
                fill={hasGradient ? `url(#tp-top-${safeId})` : '#F2CA5A'}
                stroke="#7B5210"
                strokeWidth={1.4}
              />
              <Ellipse
                cx={cx}
                cy={topCy}
                rx={Math.max(8, topRx - 7)}
                ry={Math.max(4, topRy - 3.5)}
                fill="none"
                stroke="#FFF7CE"
                strokeOpacity={0.82}
                strokeWidth={1.15}
                strokeDasharray="4 3"
              />
              <Ellipse
                cx={cx}
                cy={topCy + 0.8}
                rx={topRx * 0.56}
                ry={topRy * 0.52}
                fill={hasRadial ? `url(#tp-contact-${safeId})` : '#5C3B0A'}
                fillOpacity={hasRadial ? 1 : 0.3}
              />
            </>
          )}
        </Svg>
      )}

      {children ? (
        <View style={[styles.pedestalContent, { bottom: Math.round(h * 0.52) }]}>
          {children}
        </View>
      ) : null}
    </View>
  );
};

/**
 * Deep-navy puppet-theater stage backdrop with:
 * - Silky ultra-soft radial feathered golden theater spotlight glow (ZERO sharp beam lines)
 * - Deep velvet-shaded 4-pleat navy curtains with antique-gold braided tie-backs,
 *   hanging tassels, and golden braided fringe hem trim meeting the wooden stage floor
 * - Curved warm wood-grain stage floor with perspective plank seams grounding `TheaterPedestal`
 * - Varied delicate falling gold foil diamonds, dainty paper ribbon flecks & 4-point sparkles
 *   (100% static SVG, zero frame loops)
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
  const hasSvg = isSvgEl(Svg);
  const hasGradient = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);
  const hasRadial = isSvgEl(Defs) && isSvgEl(RadialGradient) && isSvgEl(Stop);
  const hasPath = isSvgEl(Path);
  const hasPolygon = isSvgEl(Polygon);
  const hasEllipse = isSvgEl(Ellipse);
  const hasLine = isSvgEl(Line);
  const hasCircle = isSvgEl(Circle);
  const hasG = isSvgEl(G);

  const w = curtainIntensity === 'full' ? 76 : 48;
  const wrapG = (node: React.ReactNode) => (hasG ? <G>{node}</G> : <>{node}</>);

  const leftUpperScallop = buildScallopedEdge(w + 10, 0, w - 4, 130, w * 0.44, 248, 8, -4.2);
  const leftLowerScallop = buildScallopedEdge(w * 0.44, 260, w * 0.78, 355, w * 0.64, 428, 6, -4.2);
  const rightUpperScallop = buildScallopedEdge(360 - (w + 10), 0, 360 - (w - 4), 130, 360 - w * 0.44, 248, 8, 4.2);
  const rightLowerScallop = buildScallopedEdge(360 - w * 0.44, 260, 360 - w * 0.78, 355, 360 - w * 0.64, 428, 6, 4.2);

  // Golden braided fringe/tassel strands along the curved bottom edge of both navy side curtains
  const leftFringe = buildFringeStrands(2, w * 0.63, 431, 4, 14, 9);
  const rightFringe = buildFringeStrands(360 - w * 0.63, 358, 431, 4, 14, 9);

  const stagePlanks: readonly (readonly [number, number, number, number])[] = [
    [66, 368, 22, 446],
    [104, 366, 78, 464],
    [142, 364, 134, 474],
    [180, 364, 180, 477],
    [218, 364, 226, 474],
    [256, 366, 282, 464],
    [294, 368, 338, 446],
  ];

  return (
    <View testID={testID} style={[styles.backdrop, style]}>
      {textureOverlay ?? (textured ? <PaperTextureLayer tone="navy" opacity={0.7} /> : null)}

      {/* Full-bleed puppet-theater stage SVG backdrop (static, zero frame loops) */}
      {hasSvg && (
        <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
          <Svg width="100%" height="100%" viewBox="0 0 360 640" preserveAspectRatio="none">
            {hasGradient && (
              <Defs>
                {/* Ultra-soft feathered radial theater spotlight glows (ZERO hard straight beam edges!) */}
                {hasRadial && (
                  <>
                    <RadialGradient id={`tc-rad-dome-${safeId}`} cx="50%" cy="24%" r="64%">
                      <Stop offset="0" stopColor="#FFF2C4" stopOpacity="0.34" />
                      <Stop offset="0.35" stopColor="#FFE190" stopOpacity="0.18" />
                      <Stop offset="0.68" stopColor="#EBBF52" stopOpacity="0.06" />
                      <Stop offset="1" stopColor="#1E2C3A" stopOpacity="0" />
                    </RadialGradient>
                    <RadialGradient id={`tc-rad-mid-${safeId}`} cx="50%" cy="46%" r="54%">
                      <Stop offset="0" stopColor="#FFE9A8" stopOpacity="0.22" />
                      <Stop offset="0.48" stopColor="#F5CA62" stopOpacity="0.09" />
                      <Stop offset="1" stopColor="#1E2C3A" stopOpacity="0" />
                    </RadialGradient>
                    <RadialGradient id={`tc-floor-pool-${safeId}`} cx="50%" cy="50%" r="50%">
                      <Stop offset="0" stopColor="#FFE6A8" stopOpacity="0.36" />
                      <Stop offset="0.55" stopColor="#E6B254" stopOpacity="0.15" />
                      <Stop offset="1" stopColor="#8C6238" stopOpacity="0" />
                    </RadialGradient>
                  </>
                )}

                {/* Warm wood-grain puppet-theater stage floor gradient */}
                <LinearGradient id={`tc-wood-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#5D3E22" />
                  <Stop offset="0.2" stopColor="#8C6238" />
                  <Stop offset="0.5" stopColor="#B48652" />
                  <Stop offset="0.8" stopColor="#8C6238" />
                  <Stop offset="1" stopColor="#5D3E22" />
                </LinearGradient>
                <LinearGradient id={`tc-wood-depth-${safeId}`} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#26180C" stopOpacity="0.56" />
                  <Stop offset="0.32" stopColor="#593B1E" stopOpacity="0.12" />
                  <Stop offset="0.82" stopColor="#FFE6B0" stopOpacity="0.08" />
                  <Stop offset="1" stopColor="#3B2410" stopOpacity="0.32" />
                </LinearGradient>

                {/* Deep velvet cylindrical navy curtain pleat gradients */}
                <LinearGradient id={`tc-pleat-l1-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#0B141E" />
                  <Stop offset="0.48" stopColor="#2E4760" />
                  <Stop offset="0.8" stopColor="#1D3043" />
                  <Stop offset="1" stopColor="#395572" />
                </LinearGradient>
                <LinearGradient id={`tc-pleat-l2-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#09111A" />
                  <Stop offset="0.52" stopColor="#23384D" />
                  <Stop offset="1" stopColor="#0E1824" />
                </LinearGradient>
                <LinearGradient id={`tc-pleat-r1-${safeId}`} x1="1" y1="0" x2="0" y2="0">
                  <Stop offset="0" stopColor="#0B141E" />
                  <Stop offset="0.48" stopColor="#2E4760" />
                  <Stop offset="0.8" stopColor="#1D3043" />
                  <Stop offset="1" stopColor="#395572" />
                </LinearGradient>
                <LinearGradient id={`tc-pleat-r2-${safeId}`} x1="1" y1="0" x2="0" y2="0">
                  <Stop offset="0" stopColor="#09111A" />
                  <Stop offset="0.52" stopColor="#23384D" />
                  <Stop offset="1" stopColor="#0E1824" />
                </LinearGradient>

                {/* Antique-gold braided trim sheen */}
                <LinearGradient id={`tc-gold-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#946512" />
                  <Stop offset="0.38" stopColor="#F6D57A" />
                  <Stop offset="0.7" stopColor="#D69E2B" />
                  <Stop offset="1" stopColor="#83570E" />
                </LinearGradient>
              </Defs>
            )}

            {/* ULTRA-SOFT FEATHERED RADIAL THEATER SPOTLIGHT GLOW (ZERO sharp straight beam lines) */}
            {showSpotlight && hasEllipse && (
              <>
                <Ellipse
                  cx={180}
                  cy={155}
                  rx={235}
                  ry={285}
                  fill={hasRadial ? `url(#tc-rad-dome-${safeId})` : '#FFE08C'}
                  fillOpacity={hasRadial ? 1 : 0.1}
                />
                <Ellipse
                  cx={180}
                  cy={270}
                  rx={165}
                  ry={185}
                  fill={hasRadial ? `url(#tc-rad-mid-${safeId})` : '#FFE9A8'}
                  fillOpacity={hasRadial ? 1 : 0.08}
                />
              </>
            )}

            {/* CURVED WARM WOOD-GRAIN PUPPET-THEATER STAGE FLOOR */}
            {hasPath && (
              <>
                <Path
                  d="M 0 374 Q 180 356 360 374 L 360 440 Q 180 492 0 440 Z"
                  fill={hasGradient ? `url(#tc-wood-${safeId})` : '#9C7042'}
                />
                {hasGradient && (
                  <Path
                    d="M 0 374 Q 180 356 360 374 L 360 440 Q 180 492 0 440 Z"
                    fill={`url(#tc-wood-depth-${safeId})`}
                  />
                )}

                {hasLine &&
                  stagePlanks.map(([x1, y1, x2, y2], idx) => (
                    <React.Fragment key={idx}>
                      <Line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke="#4A2E14"
                        strokeOpacity={0.36}
                        strokeWidth={1.15}
                      />
                      <Line
                        x1={x1 + 1.4}
                        y1={y1}
                        x2={x2 + 1.4}
                        y2={y2}
                        stroke="#E8C289"
                        strokeOpacity={0.18}
                        strokeWidth={0.85}
                      />
                    </React.Fragment>
                  ))}

                <Path d="M 18 400 Q 180 388 342 400" fill="none" stroke="#4A2E14" strokeOpacity={0.22} strokeWidth={1} />
                <Path d="M 6 426 Q 180 422 354 426" fill="none" stroke="#4A2E14" strokeOpacity={0.2} strokeWidth={1} />

                {showSpotlight && hasEllipse && (
                  <Ellipse
                    cx={180}
                    cy={416}
                    rx={128}
                    ry={36}
                    fill={hasRadial ? `url(#tc-floor-pool-${safeId})` : '#FFE4A0'}
                    fillOpacity={hasRadial ? 1 : 0.14}
                  />
                )}

                <Path
                  d="M 0 440 Q 180 492 360 440 L 360 452 Q 180 504 0 452 Z"
                  fill={hasGradient ? `url(#tc-gold-${safeId})` : '#B88322'}
                  stroke="#6B470D"
                  strokeWidth={1.1}
                />
                <Path d="M 0 451 Q 180 503 360 451 L 360 640 L 0 640 Z" fill={PAPER.navy} />
              </>
            )}

            {/* LEFT VELVET 4-PLEAT NAVY CURTAIN + BRAIDED TIE-BACK + GOLDEN FRINGE HEM */}
            {hasPath &&
              wrapG(
                <>
                  <Path
                    d={`M 0 0 L ${w + 15} 0 Q ${w + 1} 134 ${w * 0.5} 252 Q ${w * 0.84} 348 ${w * 0.72} 436 L 0 436 Z`}
                    fill="#060D14"
                    fillOpacity={0.58}
                    transform="translate(6, 4)"
                  />

                  <Path
                    d={`M 0 0 L ${w + 10} 0 Q ${w - 4} 130 ${w * 0.44} 248 Q ${w * 0.78} 348 ${w * 0.64} 428 L 0 428 Z`}
                    fill={hasGradient ? `url(#tc-pleat-l1-${safeId})` : '#2D4359'}
                  />
                  <Path
                    d={`M 0 0 L ${w * 0.82} 0 Q ${w * 0.68} 135 ${w * 0.35} 252 Q ${w * 0.6} 346 ${w * 0.48} 428 L 0 428 Z`}
                    fill={hasGradient ? `url(#tc-pleat-l2-${safeId})` : '#1B2B3B'}
                  />
                  <Path
                    d={`M 0 0 L ${w * 0.6} 0 Q ${w * 0.49} 138 ${w * 0.25} 252 Q ${w * 0.44} 346 ${w * 0.34} 428 L 0 428 Z`}
                    fill={hasGradient ? `url(#tc-pleat-l1-${safeId})` : '#273C51'}
                  />
                  <Path
                    d={`M 0 0 L ${w * 0.34} 0 Q ${w * 0.26} 140 ${w * 0.14} 252 Q ${w * 0.24} 348 ${w * 0.17} 428 L 0 428 Z`}
                    fill={hasGradient ? `url(#tc-pleat-l2-${safeId})` : '#14212E'}
                  />

                  {/* Deep velvet pleat shadow crevices */}
                  <Path
                    d={`M ${w * 0.82} 0 Q ${w * 0.68} 135 ${w * 0.35} 252 Q ${w * 0.6} 346 ${w * 0.48} 428`}
                    fill="none"
                    stroke="#060D15"
                    strokeOpacity={0.72}
                    strokeWidth={2.5}
                  />
                  <Path
                    d={`M ${w * 0.34} 0 Q ${w * 0.26} 140 ${w * 0.14} 252 Q ${w * 0.24} 348 ${w * 0.17} 428`}
                    fill="none"
                    stroke="#060D15"
                    strokeOpacity={0.62}
                    strokeWidth={2}
                  />
                  <Path
                    d={`M ${w * 0.6} 0 Q ${w * 0.49} 138 ${w * 0.25} 252 Q ${w * 0.44} 346 ${w * 0.34} 428`}
                    fill="none"
                    stroke="#486684"
                    strokeOpacity={0.44}
                    strokeWidth={1.3}
                  />

                  {/* Golden braided hem border + hanging golden fringe tassel trim */}
                  <Path
                    d={`M 0 420 Q ${w * 0.32} 426 ${w * 0.64} 422 L ${w * 0.64} 432 Q ${w * 0.32} 436 0 431 Z`}
                    fill={hasGradient ? `url(#tc-gold-${safeId})` : '#C89224'}
                    stroke="#6F4A0E"
                    strokeWidth={1}
                  />
                  <Path
                    d={`M 1 425 Q ${w * 0.32} 430 ${w * 0.63} 426`}
                    fill="none"
                    stroke="#FFF2BF"
                    strokeOpacity={0.7}
                    strokeWidth={1}
                    strokeDasharray="3 2.5"
                  />
                  {hasLine &&
                    leftFringe.map((f, idx) => (
                      <Line
                        key={`lf-${idx}`}
                        x1={f.x}
                        y1={f.y0}
                        x2={f.x}
                        y2={f.y1}
                        stroke={f.alt ? '#F3CD68' : '#C68F22'}
                        strokeWidth={1.8}
                        strokeLinecap="round"
                      />
                    ))}

                  {/* Scalloped antique-gold inner drape trim */}
                  <Path d={leftUpperScallop} fill="none" stroke="#E8B84A" strokeWidth={2.7} strokeLinecap="round" />
                  <Path d={leftLowerScallop} fill="none" stroke="#E8B84A" strokeWidth={2.7} strokeLinecap="round" />
                  <Path
                    d={`M ${w + 9} 0 Q ${w - 5} 130 ${w * 0.43} 248 Q ${w * 0.77} 348 ${w * 0.63} 428`}
                    fill="none"
                    stroke="#A67418"
                    strokeWidth={2}
                  />

                  {/* Braided gold tie-back cord + hanging golden tassel */}
                  <Path
                    d={`M 0 241 Q ${w * 0.25} 256 ${w * 0.49} 248 L ${w * 0.48} 262 Q ${w * 0.24} 269 0 255 Z`}
                    fill={hasGradient ? `url(#tc-gold-${safeId})` : '#D9A434'}
                    stroke="#6F4A0E"
                    strokeWidth={1.2}
                  />
                  <Path
                    d={`M 3 246 Q ${w * 0.24} 259 ${w * 0.45} 252`}
                    fill="none"
                    stroke="#FFF1BE"
                    strokeOpacity={0.75}
                    strokeWidth={1.1}
                    strokeDasharray="4 3"
                  />
                  <Path
                    d={`M ${w * 0.46} 256 Q ${w * 0.56} 268 ${w * 0.52} 282`}
                    fill="none"
                    stroke="#D69E28"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                  />
                  {hasCircle && (
                    <Circle cx={w * 0.52} cy={284} r={3.6} fill="#F2CA5A" stroke="#754E10" strokeWidth={1.1} />
                  )}
                  <Path
                    d={`M ${w * 0.48} 287 L ${w * 0.56} 287 L ${w * 0.62} 312 Q ${w * 0.52} 316 ${w * 0.42} 312 Z`}
                    fill={hasGradient ? `url(#tc-gold-${safeId})` : '#D9A434'}
                    stroke="#754E10"
                    strokeWidth={1}
                  />
                </>
              )}

            {/* RIGHT VELVET 4-PLEAT NAVY CURTAIN + BRAIDED TIE-BACK + GOLDEN FRINGE HEM */}
            {hasPath &&
              wrapG(
                <>
                  <Path
                    d={`M 360 0 L ${360 - (w + 15)} 0 Q ${360 - (w + 1)} 134 ${360 - w * 0.5} 252 Q ${360 - w * 0.84} 348 ${360 - w * 0.72} 436 L 360 436 Z`}
                    fill="#060D14"
                    fillOpacity={0.58}
                    transform="translate(-6, 4)"
                  />

                  <Path
                    d={`M 360 0 L ${360 - (w + 10)} 0 Q ${360 - (w - 4)} 130 ${360 - w * 0.44} 248 Q ${360 - w * 0.78} 348 ${360 - w * 0.64} 428 L 360 428 Z`}
                    fill={hasGradient ? `url(#tc-pleat-r1-${safeId})` : '#2D4359'}
                  />
                  <Path
                    d={`M 360 0 L ${360 - w * 0.82} 0 Q ${360 - w * 0.68} 135 ${360 - w * 0.35} 252 Q ${360 - w * 0.6} 346 ${360 - w * 0.48} 428 L 360 428 Z`}
                    fill={hasGradient ? `url(#tc-pleat-r2-${safeId})` : '#1B2B3B'}
                  />
                  <Path
                    d={`M 360 0 L ${360 - w * 0.6} 0 Q ${360 - w * 0.49} 138 ${360 - w * 0.25} 252 Q ${360 - w * 0.44} 346 ${360 - w * 0.34} 428 L 360 428 Z`}
                    fill={hasGradient ? `url(#tc-pleat-r1-${safeId})` : '#273C51'}
                  />
                  <Path
                    d={`M 360 0 L ${360 - w * 0.34} 0 Q ${360 - w * 0.26} 140 ${360 - w * 0.14} 252 Q ${360 - w * 0.24} 348 ${360 - w * 0.17} 428 L 360 428 Z`}
                    fill={hasGradient ? `url(#tc-pleat-r2-${safeId})` : '#14212E'}
                  />

                  <Path
                    d={`M ${360 - w * 0.82} 0 Q ${360 - w * 0.68} 135 ${360 - w * 0.35} 252 Q ${360 - w * 0.6} 346 ${360 - w * 0.48} 428`}
                    fill="none"
                    stroke="#060D15"
                    strokeOpacity={0.72}
                    strokeWidth={2.5}
                  />
                  <Path
                    d={`M ${360 - w * 0.34} 0 Q ${360 - w * 0.26} 140 ${360 - w * 0.14} 252 Q ${360 - w * 0.24} 348 ${360 - w * 0.17} 428`}
                    fill="none"
                    stroke="#060D15"
                    strokeOpacity={0.62}
                    strokeWidth={2}
                  />
                  <Path
                    d={`M ${360 - w * 0.6} 0 Q ${360 - w * 0.49} 138 ${360 - w * 0.25} 252 Q ${360 - w * 0.44} 346 ${360 - w * 0.34} 428`}
                    fill="none"
                    stroke="#486684"
                    strokeOpacity={0.44}
                    strokeWidth={1.3}
                  />

                  {/* Golden braided hem border + hanging golden fringe tassel trim */}
                  <Path
                    d={`M 360 420 Q ${360 - w * 0.32} 426 ${360 - w * 0.64} 422 L ${360 - w * 0.64} 432 Q ${360 - w * 0.32} 436 360 431 Z`}
                    fill={hasGradient ? `url(#tc-gold-${safeId})` : '#C89224'}
                    stroke="#6F4A0E"
                    strokeWidth={1}
                  />
                  <Path
                    d={`M 359 425 Q ${360 - w * 0.32} 430 ${360 - w * 0.63} 426`}
                    fill="none"
                    stroke="#FFF2BF"
                    strokeOpacity={0.7}
                    strokeWidth={1}
                    strokeDasharray="3 2.5"
                  />
                  {hasLine &&
                    rightFringe.map((f, idx) => (
                      <Line
                        key={`rf-${idx}`}
                        x1={f.x}
                        y1={f.y0}
                        x2={f.x}
                        y2={f.y1}
                        stroke={f.alt ? '#F3CD68' : '#C68F22'}
                        strokeWidth={1.8}
                        strokeLinecap="round"
                      />
                    ))}

                  <Path d={rightUpperScallop} fill="none" stroke="#E8B84A" strokeWidth={2.7} strokeLinecap="round" />
                  <Path d={rightLowerScallop} fill="none" stroke="#E8B84A" strokeWidth={2.7} strokeLinecap="round" />
                  <Path
                    d={`M ${360 - (w + 9)} 0 Q ${360 - (w - 5)} 130 ${360 - w * 0.43} 248 Q ${360 - w * 0.77} 348 ${360 - w * 0.63} 428`}
                    fill="none"
                    stroke="#A67418"
                    strokeWidth={2}
                  />

                  <Path
                    d={`M 360 241 Q ${360 - w * 0.25} 256 ${360 - w * 0.49} 248 L ${360 - w * 0.48} 262 Q ${360 - w * 0.24} 269 360 255 Z`}
                    fill={hasGradient ? `url(#tc-gold-${safeId})` : '#D9A434'}
                    stroke="#6F4A0E"
                    strokeWidth={1.2}
                  />
                  <Path
                    d={`M 357 246 Q ${360 - w * 0.24} 259 ${360 - w * 0.45} 252`}
                    fill="none"
                    stroke="#FFF1BE"
                    strokeOpacity={0.75}
                    strokeWidth={1.1}
                    strokeDasharray="4 3"
                  />
                  <Path
                    d={`M ${360 - w * 0.46} 256 Q ${360 - w * 0.56} 268 ${360 - w * 0.52} 282`}
                    fill="none"
                    stroke="#D69E28"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                  />
                  {hasCircle && (
                    <Circle cx={360 - w * 0.52} cy={284} r={3.6} fill="#F2CA5A" stroke="#754E10" strokeWidth={1.1} />
                  )}
                  <Path
                    d={`M ${360 - w * 0.48} 287 L ${360 - w * 0.56} 287 L ${360 - w * 0.62} 312 Q ${360 - w * 0.52} 316 ${360 - w * 0.42} 312 Z`}
                    fill={hasGradient ? `url(#tc-gold-${safeId})` : '#D9A434'}
                    stroke="#754E10"
                    strokeWidth={1}
                  />
                </>
              )}

            {/* GRACEFUL CURVED DOUBLE-SWAG TOP PROSCENIUM VALANCE */}
            {hasPath &&
              wrapG(
                <>
                  <Path d="M 0 0 L 146 0 Q 74 74 0 64 Z" fill="#060D14" fillOpacity={0.52} transform="translate(0, 7)" />
                  <Path d="M 360 0 L 214 0 Q 286 74 360 64 Z" fill="#060D14" fillOpacity={0.52} transform="translate(0, 7)" />
                  <Path d="M 78 0 L 282 0 Q 180 86 78 0 Z" fill="#060D14" fillOpacity={0.54} transform="translate(0, 8)" />

                  <Path d="M 0 0 L 146 0 Q 74 68 0 58 Z" fill="#1A2C3E" stroke="#D9A638" strokeWidth={3.6} />
                  <Path d="M 360 0 L 214 0 Q 286 68 360 58 Z" fill="#1A2C3E" stroke="#D9A638" strokeWidth={3.6} />
                  <Path d="M 0 0 L 122 0 Q 60 48 0 42 Z" fill="#273D53" stroke="#111E2B" strokeWidth={1.2} />
                  <Path d="M 360 0 L 238 0 Q 300 48 360 42 Z" fill="#273D53" stroke="#111E2B" strokeWidth={1.2} />
                  <Path d="M 0 0 L 96 0 Q 46 28 0 24 Z" fill="#314A63" stroke="#182838" strokeWidth={1} />
                  <Path d="M 360 0 L 264 0 Q 314 28 360 24 Z" fill="#314A63" stroke="#182838" strokeWidth={1} />

                  <Path d="M 78 0 L 282 0 Q 180 80 78 0 Z" fill="#213549" stroke="#E5B646" strokeWidth={3.8} />
                  <Path d="M 102 0 L 258 0 Q 180 56 102 0 Z" fill="#2D455C" stroke="#142333" strokeWidth={1.2} />
                  <Path d="M 128 0 L 232 0 Q 180 34 128 0 Z" fill="#37526D" stroke="#1D2E40" strokeWidth={1} />
                </>
              )}

            {/* HANGING GOLD STARS, DELICATE ASYMMETRIC FALLING GOLD FOIL DIAMONDS & 4-POINT SPARKLES */}
            {showStars &&
              wrapG(
                <>
                  {hasLine && hasPolygon && (
                    <>
                      <Line x1="28" y1="54" x2="28" y2="152" stroke="#F5D376" strokeOpacity={0.72} strokeWidth={1.1} />
                      <Polygon points={STAR_POINTS(28, 160, 14, 6.2)} fill="#EBBF4E" stroke="#8A5E14" strokeWidth={1.15} />
                      <Line x1="74" y1="36" x2="74" y2="86" stroke="#F5D376" strokeOpacity={0.68} strokeWidth={1.05} />
                      <Polygon points={STAR_POINTS(74, 94, 10.5, 4.6)} fill="#F7DA82" stroke="#8A5E14" strokeWidth={1.05} />
                      <Line x1="332" y1="52" x2="332" y2="118" stroke="#F5D376" strokeOpacity={0.72} strokeWidth={1.1} />
                      <Polygon points={STAR_POINTS(332, 126, 13, 5.7)} fill="#EBBF4E" stroke="#8A5E14" strokeWidth={1.15} />
                    </>
                  )}

                  {/* Varied delicate curved gold foil ribbon flecks (asymmetric, clear of center hero head/ears) */}
                  {hasPath && (
                    <>
                      <Path d="M 68 232 Q 76 226 82 234 Q 74 238 68 232 Z" fill="#F5CC5C" />
                      <Path d="M 88 286 Q 97 281 101 290 Q 93 294 88 286 Z" fill="#FFE488" />
                      <Path d="M 272 224 Q 282 219 286 228 Q 277 232 272 224 Z" fill="#FFE076" />
                      <Path d="M 294 274 Q 303 269 306 278 Q 298 282 294 274 Z" fill="#D9A32A" />
                      <Path d="M 52 294 Q 59 290 62 298 Q 55 301 52 294 Z" fill="#E8B84A" />
                      <Path d="M 254 328 Q 262 323 266 331 Q 258 335 254 328 Z" fill="#F7D672" />
                      {/* Dainty thin asymmetric curling foil wisps far left/right */}
                      <Path d="M 62 184 Q 72 190 66 202 Q 61 210 70 216" fill="none" stroke="#F7D878" strokeWidth={2.2} strokeLinecap="round" strokeOpacity={0.85} />
                      <Path d="M 298 188 Q 288 196 294 208 Q 299 216 290 223" fill="none" stroke="#EBBF4E" strokeWidth={2.2} strokeLinecap="round" strokeOpacity={0.85} />
                    </>
                  )}

                  {/* Crisp paper-cut 4-point star sparkles & tumbling gold foil diamonds */}
                  {hasPolygon && (
                    <>
                      <Polygon points={DIAMOND_POINTS(104, 212, 8)} fill="#FFF0AE" />
                      <Polygon points={DIAMOND_POINTS(258, 196, 7.5)} fill="#FFF0AE" />
                      <Polygon points={DIAMOND_POINTS(278, 308, 7)} fill="#F5D376" />
                      <Polygon points={DIAMOND_POINTS(82, 326, 6.5)} fill="#E8B84A" />
                      <Polygon points={DIAMOND_POINTS(292, 150, 5.5)} fill="#F5D376" />
                      <Polygon points={DIAMOND_POINTS(56, 256, 5)} fill="#FFF0AE" />
                      <Polygon points="96,248 102,244 105,250 99,254" fill="#FFE066" />
                      <Polygon points="264,264 270,260 272,267 266,270" fill="#F4C438" />
                      <Polygon points="304,244 310,240 313,246 307,249" fill="#FBE48E" />
                      <Polygon points="70,350 75,346 78,352 73,355" fill="#E5A91F" />
                    </>
                  )}
                </>
              )}
          </Svg>
        </View>
      )}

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
