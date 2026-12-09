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
  /** Main content rendered inside the matte slate-navy spotlight theater. */
  children?: React.ReactNode;
  /** Optional hero standee or prize perched centered on top of the 2-tier corrugated golden pedestal. */
  stageContent?: React.ReactNode;
  /** Render the 2-tier corrugated scalloped golden cardstock pedestal beneath `stageContent`. Defaults to `true`. */
  showPedestal?: boolean;
  /** Pedestal width in px. Defaults to `230`. */
  pedestalWidth?: number;
  /** Render the warm golden volumetric theater spotlight cone & floor pool glow. Defaults to `true`. */
  showSpotlight?: boolean;
  /** Render hanging cut-paper gold stars on strings, falling gold foil ribbons & 4-point sparkles. Defaults to `true`. */
  showStars?: boolean;
  /** Curtain drape thickness (`'full'` for full-screen reveals, `'compact'` for modals). Defaults to `'full'`. */
  curtainIntensity?: 'full' | 'compact';
  /** Render seamless matte slate-navy paper grain texture on backdrop & curtains. Defaults to `true`. */
  textured?: boolean;
  /** Optional custom seamless navy texture overlay. */
  textureOverlay?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface TheaterPedestalProps {
  width?: number;
  children?: React.ReactNode;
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
 * 2-tier tiered corrugated-cardboard golden podium with cylindrical Sunny Yellow
 * to warm bronze shading, wavy corrugated kraft-gold flute band beneath Tier 2's
 * lip, scalloped golden paper apron, embossed 3D stars on Tier 1, stitched top rim,
 * and centered warm contact shadow grounding the hero standee.
 */
export const TheaterPedestal: React.FC<TheaterPedestalProps> = ({
  width = 230,
  children,
  style,
  testID,
}) => {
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

  // Wavy corrugated cardboard flute path curving seamlessly along Tier 2's upper lip (Ref 08!)
  const corrugatedWavePath = (() => {
    const flutes = 26;
    const segs: string[] = [];
    for (let i = 0; i <= flutes; i++) {
      const t = 0.02 + (i / flutes) * 0.96;
      const ang = Math.PI * t;
      const x = cx - Math.cos(ang) * (botRx - 0.6);
      const baseY = botCy + Math.sin(ang) * botRy + 2.8;
      const offset = i % 2 === 0 ? -1.8 : 1.8;
      if (i === 0) {
        segs.push(`M ${x.toFixed(1)} ${(baseY + offset).toFixed(1)}`);
      } else {
        const prevT = 0.02 + ((i - 0.5) / flutes) * 0.96;
        const prevAng = Math.PI * prevT;
        const px = cx - Math.cos(prevAng) * (botRx - 0.6);
        const py = botCy + Math.sin(prevAng) * botRy + 2.8;
        segs.push(`Q ${px.toFixed(1)} ${(py - offset * 1.15).toFixed(1)} ${x.toFixed(1)} ${(baseY + offset).toFixed(1)}`);
      }
    }
    return segs.join(' ');
  })();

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
    const y0 = botCy + Math.sin(a0) * botRy + 4.4;
    const x1 = cx - Math.cos(a1) * botRx;
    const y1 = botCy + Math.sin(a1) * botRy + 4.4;
    const xm = cx - Math.cos(am) * (botRx + 1.4);
    const ym = botCy + Math.sin(am) * (botRy + 1.4) + tier2H * 0.98;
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
                <Stop offset="0" stopColor="#855814" />
                <Stop offset="0.18" stopColor="#D6A028" />
                <Stop offset="0.38" stopColor="#FFE885" />
                <Stop offset="0.58" stopColor="#E9B832" />
                <Stop offset="0.82" stopColor="#B37D1A" />
                <Stop offset="1" stopColor="#724A0E" />
              </LinearGradient>
              <LinearGradient id={`tp-top-${safeId}`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#FFF8CA" />
                <Stop offset="0.52" stopColor="#F6CA32" />
                <Stop offset="1" stopColor="#D49C1C" />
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

          {/* Grounded elliptical stage cast shadows */}
          {hasEllipse && (
            <>
              <Ellipse
                cx={cx}
                cy={botCy + tier2H + 4.8}
                rx={botRx * 1.13}
                ry={botRy * 0.96}
                fill="#1D1207"
                fillOpacity={0.38}
              />
              <Ellipse
                cx={cx}
                cy={botCy + tier2H + 2.5}
                rx={botRx * 1.02}
                ry={botRy * 0.88}
                fill="#180F06"
                fillOpacity={0.55}
              />
            </>
          )}

          {/* Tier 2 lower cylindrical podium wall */}
          {hasPath && (
            <Path
              d={`M ${cx - botRx} ${botCy} L ${cx - botRx} ${botCy + tier2H} A ${botRx} ${botRy} 0 0 0 ${cx + botRx} ${botCy + tier2H} L ${cx + botRx} ${botCy} Z`}
              fill={hasGradient ? `url(#tp-gold-${safeId})` : '#C99622'}
              stroke="#6F490E"
              strokeWidth={1.35}
            />
          )}

          {/* Scalloped golden paper apron around Tier 2 */}
          {hasPath &&
            scallopPaths.map((d, idx) => (
              <React.Fragment key={idx}>
                <Path d={d} fill="#4D3108" fillOpacity={0.28} transform="translate(0, 1.5)" />
                <Path
                  d={d}
                  fill={idx % 2 === 0 ? '#EEBE40' : '#D9A729'}
                  stroke="#FFF3B8"
                  strokeOpacity={0.8}
                  strokeWidth={1}
                />
              </React.Fragment>
            ))}

          {/* Signature wavy corrugated kraft-gold cardboard band beneath Tier 2's rim (Ref 08!) */}
          {hasPath && (
            <>
              <Path
                d={`M ${cx - botRx + 0.5} ${botCy} L ${cx - botRx + 0.5} ${botCy + 6.2} A ${botRx - 0.5} ${botRy} 0 0 0 ${cx + botRx - 0.5} ${botCy + 6.2} L ${cx + botRx - 0.5} ${botCy} A ${botRx - 0.5} ${botRy} 0 0 1 ${cx - botRx + 0.5} ${botCy} Z`}
                fill="#4D3012"
                fillOpacity={0.94}
              />
              <Path
                d={corrugatedWavePath}
                fill="none"
                stroke="#3A210A"
                strokeWidth={2.2}
                strokeLinecap="round"
                transform="translate(0, 0.7)"
              />
              <Path
                d={corrugatedWavePath}
                fill="none"
                stroke="#F2CD72"
                strokeWidth={1.55}
                strokeLinecap="round"
              />
              <Path
                d={corrugatedWavePath}
                fill="none"
                stroke="#FFF5C8"
                strokeOpacity={0.65}
                strokeWidth={0.65}
                strokeLinecap="round"
              />
            </>
          )}

          {/* Tier 2 sunlit upper deck */}
          {hasEllipse && (
            <>
              <Ellipse
                cx={cx}
                cy={botCy}
                rx={botRx}
                ry={botRy}
                fill="#F0C240"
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

          {/* Tier 1 upper cylindrical podium wall */}
          {hasPath && (
            <Path
              d={`M ${cx - topRx} ${topCy} L ${cx - topRx} ${topCy + tier1H} A ${topRx} ${topRy} 0 0 0 ${cx + topRx} ${topCy + tier1H} L ${cx + topRx} ${topCy} Z`}
              fill={hasGradient ? `url(#tp-gold-${safeId})` : '#C99622'}
              stroke="#6F490E"
              strokeWidth={1.35}
            />
          )}

          {/* Embossed cut-paper gold stars wrapping Tier 1 */}
          {hasPolygon &&
            starAngles.map((t, idx) => {
              const ang = Math.PI * t;
              const sx = cx - Math.cos(ang) * (topRx * 0.88);
              const sy = topCy + Math.sin(ang) * topRy + tier1H * 0.54;
              return (
                <React.Fragment key={idx}>
                  <Polygon
                    points={STAR_POINTS(sx, sy + 1.1, 5.2, 2.3)}
                    fill="#5C3B09"
                    fillOpacity={0.48}
                  />
                  <Polygon
                    points={STAR_POINTS(sx, sy, 5.0, 2.2)}
                    fill="#FFF4B8"
                    stroke="#8A5E14"
                    strokeWidth={0.75}
                  />
                </React.Fragment>
              );
            })}

          {/* Tier 1 sunlit top surface + stitched rim + standee contact shadow */}
          {hasEllipse && (
            <>
              <Ellipse
                cx={cx}
                cy={topCy}
                rx={topRx}
                ry={topRy}
                fill={hasGradient ? `url(#tp-top-${safeId})` : '#F6CA32'}
                stroke="#7B5210"
                strokeWidth={1.4}
              />
              <Ellipse
                cx={cx}
                cy={topCy}
                rx={Math.max(8, topRx - 7)}
                ry={Math.max(4, topRy - 3.5)}
                fill="none"
                stroke="#FFF9D6"
                strokeOpacity={0.86}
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
 * Deep matte slate-navy paper puppet-theater backdrop (`#23303E` / `#2E3E50`,
 * NEVER bright royal blue!) with:
 * - Warm volumetric golden spotlight cone pouring from top-center onto the podium
 *   paired with feathered radial stage glows
 * - Matte textured slate-navy 4-pleat cut-paper curtains with warm golden trim &
 *   non-colliding tiebacks/tassels tucked cleanly to the outer edges
 * - Curved warm wood-grain stage floor grounding `TheaterPedestal`
 * - Hanging cut-paper gold stars on thin strings, curling gold foil ribbons &
 *   4-point sparkles (100% static SVG, zero frame loops)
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

  // Slimmer, outer-tucked curtain drapes raised cleanly above the stage lip & reward cards
  const w = curtainIntensity === 'full' ? 56 : 38;
  const wrapG = (node: React.ReactNode) => (hasG ? <G>{node}</G> : <>{node}</>);

  const leftUpperScallop = buildScallopedEdge(w + 10, 0, w - 4, 114, w * 0.4, 212, 8, -3.5);
  const leftLowerScallop = buildScallopedEdge(w * 0.4, 224, w * 0.68, 298, w * 0.54, 368, 6, -3.5);
  const rightUpperScallop = buildScallopedEdge(360 - (w + 10), 0, 360 - (w - 4), 114, 360 - w * 0.4, 212, 8, 3.5);
  const rightLowerScallop = buildScallopedEdge(360 - w * 0.4, 224, 360 - w * 0.68, 298, 360 - w * 0.54, 368, 6, 3.5);

  // Golden braided fringe/tassel strands along the raised curved bottom hem (well above bottom ribbon & reward cards!)
  const leftFringe = buildFringeStrands(2, w * 0.53, 370, 3, 12, 7.5);
  const rightFringe = buildFringeStrands(360 - w * 0.53, 358, 370, 3, 12, 7.5);

  const stagePlanks: readonly (readonly [number, number, number, number])[] = [
    [66, 350, 22, 418],
    [104, 348, 78, 434],
    [142, 346, 134, 444],
    [180, 346, 180, 447],
    [218, 346, 226, 444],
    [256, 348, 282, 434],
    [294, 350, 338, 418],
  ];

  return (
    <View testID={testID} style={[styles.backdrop, style]}>
      {textureOverlay ?? (textured ? <PaperTextureLayer tone="navy" opacity={0.78} /> : null)}

      {/* Full-bleed puppet-theater stage SVG backdrop (static, zero frame loops) */}
      {hasSvg && (
        <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
          <Svg width="100%" height="100%" viewBox="0 0 360 640" preserveAspectRatio="none">
            {hasGradient && (
              <Defs>
                {/* Softly horizontally feathered golden spotlight beams (bell-curve horizontal alpha — ZERO sharp straight borders!) */}
                <LinearGradient id={`tc-beam-h-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#FFE696" stopOpacity="0" />
                  <Stop offset="0.14" stopColor="#FFE696" stopOpacity="0.06" />
                  <Stop offset="0.32" stopColor="#FFEBAA" stopOpacity="0.16" />
                  <Stop offset="0.5" stopColor="#FFF6D2" stopOpacity="0.26" />
                  <Stop offset="0.68" stopColor="#FFEBAA" stopOpacity="0.16" />
                  <Stop offset="0.86" stopColor="#FFE696" stopOpacity="0.06" />
                  <Stop offset="1" stopColor="#FFE696" stopOpacity="0" />
                </LinearGradient>
                <LinearGradient id={`tc-beam-core-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#FFF4C4" stopOpacity="0" />
                  <Stop offset="0.22" stopColor="#FFF4C4" stopOpacity="0.09" />
                  <Stop offset="0.5" stopColor="#FFFBE0" stopOpacity="0.22" />
                  <Stop offset="0.78" stopColor="#FFF4C4" stopOpacity="0.09" />
                  <Stop offset="1" stopColor="#FFF4C4" stopOpacity="0" />
                </LinearGradient>
                {/* Soft vertical vignette mask to gently taper the lower edge of the spotlight cone */}
                <LinearGradient id={`tc-beam-fade-${safeId}`} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#23303E" stopOpacity="0" />
                  <Stop offset="0.55" stopColor="#23303E" stopOpacity="0.08" />
                  <Stop offset="1" stopColor="#23303E" stopOpacity="0.48" />
                </LinearGradient>

                {hasRadial && (
                  <>
                    <RadialGradient id={`tc-rad-dome-${safeId}`} cx="50%" cy="22%" r="60%">
                      <Stop offset="0" stopColor="#FFF5CC" stopOpacity="0.34" />
                      <Stop offset="0.36" stopColor="#FFE08C" stopOpacity="0.16" />
                      <Stop offset="0.7" stopColor="#E6B84C" stopOpacity="0.05" />
                      <Stop offset="1" stopColor="#23303E" stopOpacity="0" />
                    </RadialGradient>
                    <RadialGradient id={`tc-rad-mid-${safeId}`} cx="50%" cy="48%" r="52%">
                      <Stop offset="0" stopColor="#FFEBA6" stopOpacity="0.24" />
                      <Stop offset="0.5" stopColor="#F5C95B" stopOpacity="0.09" />
                      <Stop offset="1" stopColor="#23303E" stopOpacity="0" />
                    </RadialGradient>
                    <RadialGradient id={`tc-floor-pool-${safeId}`} cx="50%" cy="50%" r="50%">
                      <Stop offset="0" stopColor="#FFE9A8" stopOpacity="0.44" />
                      <Stop offset="0.55" stopColor="#E6B454" stopOpacity="0.18" />
                      <Stop offset="1" stopColor="#8C6238" stopOpacity="0" />
                    </RadialGradient>
                  </>
                )}

                {/* Warm wood-grain puppet-theater stage floor gradient */}
                <LinearGradient id={`tc-wood-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#5C3E22" />
                  <Stop offset="0.2" stopColor="#8B623A" />
                  <Stop offset="0.5" stopColor="#B68A57" />
                  <Stop offset="0.8" stopColor="#8B623A" />
                  <Stop offset="1" stopColor="#5C3E22" />
                </LinearGradient>
                <LinearGradient id={`tc-wood-depth-${safeId}`} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#26180C" stopOpacity="0.52" />
                  <Stop offset="0.32" stopColor="#593B1E" stopOpacity="0.12" />
                  <Stop offset="0.82" stopColor="#FFE8B6" stopOpacity="0.09" />
                  <Stop offset="1" stopColor="#3B2410" stopOpacity="0.32" />
                </LinearGradient>

                {/* Deep matte slate-navy paper curtain pleat gradients (muted #1B2632..#37485A, NEVER bright royal blue) */}
                <LinearGradient id={`tc-pleat-l1-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#16202B" />
                  <Stop offset="0.48" stopColor="#2E3E50" />
                  <Stop offset="0.8" stopColor="#22303F" />
                  <Stop offset="1" stopColor="#384A5E" />
                </LinearGradient>
                <LinearGradient id={`tc-pleat-l2-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#131C26" />
                  <Stop offset="0.52" stopColor="#253444" />
                  <Stop offset="1" stopColor="#17222E" />
                </LinearGradient>
                <LinearGradient id={`tc-pleat-r1-${safeId}`} x1="1" y1="0" x2="0" y2="0">
                  <Stop offset="0" stopColor="#16202B" />
                  <Stop offset="0.48" stopColor="#2E3E50" />
                  <Stop offset="0.8" stopColor="#22303F" />
                  <Stop offset="1" stopColor="#384A5E" />
                </LinearGradient>
                <LinearGradient id={`tc-pleat-r2-${safeId}`} x1="1" y1="0" x2="0" y2="0">
                  <Stop offset="0" stopColor="#131C26" />
                  <Stop offset="0.52" stopColor="#253444" />
                  <Stop offset="1" stopColor="#17222E" />
                </LinearGradient>

                {/* Warm antique-gold braided curtain trim */}
                <LinearGradient id={`tc-gold-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#946512" />
                  <Stop offset="0.38" stopColor="#F6D57A" />
                  <Stop offset="0.7" stopColor="#D69E2B" />
                  <Stop offset="1" stopColor="#83570E" />
                </LinearGradient>
              </Defs>
            )}

            {/* WARM SILKY FEATHERED VOLUMETRIC GOLDEN SPOTLIGHT (ZERO sharp diagonal cut lines!) */}
            {showSpotlight && (
              <>
                {hasPath && (
                  <>
                    {/* Wide silky outer spotlight wash (fades smoothly to 0 opacity at both outer edges) */}
                    <Path
                      d="M 118 0 L 242 0 L 348 390 Q 180 412 12 390 Z"
                      fill={hasGradient ? `url(#tc-beam-h-${safeId})` : '#FFE496'}
                      fillOpacity={hasGradient ? 1 : 0.1}
                    />
                    {/* Warmer feathered central stage shaft pouring gently onto hero & podium */}
                    <Path
                      d="M 146 0 L 214 0 L 284 388 Q 180 404 76 388 Z"
                      fill={hasGradient ? `url(#tc-beam-core-${safeId})` : '#FFF4C8'}
                      fillOpacity={hasGradient ? 1 : 0.1}
                    />
                    {/* Gentle lower vertical taper so beam melts softly into the stage horizon */}
                    {hasGradient && (
                      <Path
                        d="M 0 180 L 360 180 L 360 392 L 0 392 Z"
                        fill={`url(#tc-beam-fade-${safeId})`}
                      />
                    )}
                  </>
                )}
                {hasEllipse && (
                  <>
                    <Ellipse
                      cx={180}
                      cy={138}
                      rx={225}
                      ry={260}
                      fill={hasRadial ? `url(#tc-rad-dome-${safeId})` : '#FFE08C'}
                      fillOpacity={hasRadial ? 1 : 0.1}
                    />
                    <Ellipse
                      cx={180}
                      cy={264}
                      rx={165}
                      ry={180}
                      fill={hasRadial ? `url(#tc-rad-mid-${safeId})` : '#FFE9A8'}
                      fillOpacity={hasRadial ? 1 : 0.08}
                    />
                  </>
                )}
              </>
            )}

            {/* CURVED WARM WOOD-GRAIN PUPPET-THEATER STAGE FLOOR */}
            {hasPath && (
              <>
                <Path
                  d="M 0 354 Q 180 338 360 354 L 360 412 Q 180 462 0 412 Z"
                  fill={hasGradient ? `url(#tc-wood-${safeId})` : '#9C7042'}
                />
                {hasGradient && (
                  <Path
                    d="M 0 354 Q 180 338 360 354 L 360 412 Q 180 462 0 412 Z"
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

                <Path d="M 18 378 Q 180 366 342 378" fill="none" stroke="#4A2E14" strokeOpacity={0.22} strokeWidth={1} />
                <Path d="M 6 402 Q 180 398 354 402" fill="none" stroke="#4A2E14" strokeOpacity={0.2} strokeWidth={1} />

                {showSpotlight && hasEllipse && (
                  <Ellipse
                    cx={180}
                    cy={392}
                    rx={136}
                    ry={36}
                    fill={hasRadial ? `url(#tc-floor-pool-${safeId})` : '#FFE4A0'}
                    fillOpacity={hasRadial ? 1 : 0.16}
                  />
                )}

                <Path
                  d="M 0 412 Q 180 462 360 412 L 360 423 Q 180 473 0 423 Z"
                  fill={hasGradient ? `url(#tc-gold-${safeId})` : '#B88322'}
                  stroke="#6B470D"
                  strokeWidth={1.1}
                />
                <Path d="M 0 422 Q 180 472 360 422 L 360 640 L 0 640 Z" fill={PAPER.navy} />
              </>
            )}

            {/* LEFT MATTE SLATE-NAVY 4-PLEAT PAPER CURTAIN — RAISED HEMS & HIGH NON-COLLIDING TIE-BACK */}
            {hasPath &&
              wrapG(
                <>
                  <Path
                    d={`M 0 0 L ${w + 14} 0 Q ${w} 116 ${w * 0.44} 216 Q ${w * 0.74} 298 ${w * 0.6} 376 L 0 376 Z`}
                    fill="#0D141C"
                    fillOpacity={0.54}
                    transform="translate(5, 4)"
                  />

                  <Path
                    d={`M 0 0 L ${w + 10} 0 Q ${w - 4} 114 ${w * 0.4} 212 Q ${w * 0.68} 298 ${w * 0.54} 368 L 0 368 Z`}
                    fill={hasGradient ? `url(#tc-pleat-l1-${safeId})` : '#2E3E50'}
                  />
                  <Path
                    d={`M 0 0 L ${w * 0.82} 0 Q ${w * 0.68} 118 ${w * 0.32} 216 Q ${w * 0.54} 296 ${w * 0.41} 368 L 0 368 Z`}
                    fill={hasGradient ? `url(#tc-pleat-l2-${safeId})` : '#212E3C'}
                  />
                  <Path
                    d={`M 0 0 L ${w * 0.6} 0 Q ${w * 0.48} 120 ${w * 0.23} 216 Q ${w * 0.38} 296 ${w * 0.28} 368 L 0 368 Z`}
                    fill={hasGradient ? `url(#tc-pleat-l1-${safeId})` : '#2A3A4B'}
                  />
                  <Path
                    d={`M 0 0 L ${w * 0.34} 0 Q ${w * 0.25} 122 ${w * 0.13} 216 Q ${w * 0.21} 298 ${w * 0.14} 368 L 0 368 Z`}
                    fill={hasGradient ? `url(#tc-pleat-l2-${safeId})` : '#1A2531'}
                  />

                  {/* Crisp paper-fold pleat crevices */}
                  <Path
                    d={`M ${w * 0.82} 0 Q ${w * 0.68} 118 ${w * 0.32} 216 Q ${w * 0.54} 296 ${w * 0.41} 368`}
                    fill="none"
                    stroke="#0F1720"
                    strokeOpacity={0.68}
                    strokeWidth={2.2}
                  />
                  <Path
                    d={`M ${w * 0.34} 0 Q ${w * 0.25} 122 ${w * 0.13} 216 Q ${w * 0.21} 298 ${w * 0.14} 368`}
                    fill="none"
                    stroke="#0F1720"
                    strokeOpacity={0.58}
                    strokeWidth={1.8}
                  />
                  <Path
                    d={`M ${w * 0.6} 0 Q ${w * 0.48} 120 ${w * 0.23} 216 Q ${w * 0.38} 296 ${w * 0.28} 368`}
                    fill="none"
                    stroke="#4A5D71"
                    strokeOpacity={0.38}
                    strokeWidth={1.2}
                  />

                  {/* Golden braided hem border + hanging golden fringe resting cleanly atop stage floor */}
                  <Path
                    d={`M 0 360 Q ${w * 0.27} 365 ${w * 0.54} 362 L ${w * 0.54} 371 Q ${w * 0.27} 374 0 370 Z`}
                    fill={hasGradient ? `url(#tc-gold-${safeId})` : '#C89224'}
                    stroke="#6F4A0E"
                    strokeWidth={1}
                  />
                  <Path
                    d={`M 1 365 Q ${w * 0.27} 369 ${w * 0.53} 366`}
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
                        strokeWidth={1.65}
                        strokeLinecap="round"
                      />
                    ))}

                  {/* Scalloped warm-gold inner drape trim */}
                  <Path d={leftUpperScallop} fill="none" stroke="#EBC046" strokeWidth={2.4} strokeLinecap="round" />
                  <Path d={leftLowerScallop} fill="none" stroke="#EBC046" strokeWidth={2.4} strokeLinecap="round" />
                  <Path
                    d={`M ${w + 9} 0 Q ${w - 5} 114 ${w * 0.39} 212 Q ${w * 0.67} 298 ${w * 0.53} 368`}
                    fill="none"
                    stroke="#A67418"
                    strokeWidth={1.75}
                  />

                  {/* High outer-tucked braided gold tie-back cord + compact non-colliding tassel */}
                  <Path
                    d={`M 0 206 Q ${w * 0.21} 219 ${w * 0.43} 212 L ${w * 0.42} 224 Q ${w * 0.2} 230 0 218 Z`}
                    fill={hasGradient ? `url(#tc-gold-${safeId})` : '#D9A434'}
                    stroke="#6F4A0E"
                    strokeWidth={1.15}
                  />
                  <Path
                    d={`M 2 211 Q ${w * 0.2} 222 ${w * 0.39} 216`}
                    fill="none"
                    stroke="#FFF1BE"
                    strokeOpacity={0.75}
                    strokeWidth={1}
                    strokeDasharray="3.5 2.5"
                  />
                  <Path
                    d={`M ${w * 0.34} 221 Q ${w * 0.39} 231 ${w * 0.36} 242`}
                    fill="none"
                    stroke="#D69E28"
                    strokeWidth={1.9}
                    strokeLinecap="round"
                  />
                  {hasCircle && (
                    <Circle cx={w * 0.36} cy={244} r={3} fill="#F2CA5A" stroke="#754E10" strokeWidth={1} />
                  )}
                  <Path
                    d={`M ${w * 0.32} 247 L ${w * 0.4} 247 L ${w * 0.44} 266 Q ${w * 0.36} 269 ${w * 0.28} 266 Z`}
                    fill={hasGradient ? `url(#tc-gold-${safeId})` : '#D9A434'}
                    stroke="#754E10"
                    strokeWidth={0.95}
                  />
                </>
              )}

            {/* RIGHT MATTE SLATE-NAVY 4-PLEAT PAPER CURTAIN — RAISED HEMS & HIGH NON-COLLIDING TIE-BACK */}
            {hasPath &&
              wrapG(
                <>
                  <Path
                    d={`M 360 0 L ${360 - (w + 14)} 0 Q ${360 - w} 116 ${360 - w * 0.44} 216 Q ${360 - w * 0.74} 298 ${360 - w * 0.6} 376 L 360 376 Z`}
                    fill="#0D141C"
                    fillOpacity={0.54}
                    transform="translate(-5, 4)"
                  />

                  <Path
                    d={`M 360 0 L ${360 - (w + 10)} 0 Q ${360 - (w - 4)} 114 ${360 - w * 0.4} 212 Q ${360 - w * 0.68} 298 ${360 - w * 0.54} 368 L 360 368 Z`}
                    fill={hasGradient ? `url(#tc-pleat-r1-${safeId})` : '#2E3E50'}
                  />
                  <Path
                    d={`M 360 0 L ${360 - w * 0.82} 0 Q ${360 - w * 0.68} 118 ${360 - w * 0.32} 216 Q ${360 - w * 0.54} 296 ${360 - w * 0.41} 368 L 360 368 Z`}
                    fill={hasGradient ? `url(#tc-pleat-r2-${safeId})` : '#212E3C'}
                  />
                  <Path
                    d={`M 360 0 L ${360 - w * 0.6} 0 Q ${360 - w * 0.48} 120 ${360 - w * 0.23} 216 Q ${360 - w * 0.38} 296 ${360 - w * 0.28} 368 L 360 368 Z`}
                    fill={hasGradient ? `url(#tc-pleat-r1-${safeId})` : '#2A3A4B'}
                  />
                  <Path
                    d={`M 360 0 L ${360 - w * 0.34} 0 Q ${360 - w * 0.25} 122 ${360 - w * 0.13} 216 Q ${360 - w * 0.21} 298 ${360 - w * 0.14} 368 L 360 368 Z`}
                    fill={hasGradient ? `url(#tc-pleat-r2-${safeId})` : '#1A2531'}
                  />

                  <Path
                    d={`M ${360 - w * 0.82} 0 Q ${360 - w * 0.68} 118 ${360 - w * 0.32} 216 Q ${360 - w * 0.54} 296 ${360 - w * 0.41} 368`}
                    fill="none"
                    stroke="#0F1720"
                    strokeOpacity={0.68}
                    strokeWidth={2.2}
                  />
                  <Path
                    d={`M ${360 - w * 0.34} 0 Q ${360 - w * 0.25} 122 ${360 - w * 0.13} 216 Q ${360 - w * 0.21} 298 ${360 - w * 0.14} 368`}
                    fill="none"
                    stroke="#0F1720"
                    strokeOpacity={0.58}
                    strokeWidth={1.8}
                  />
                  <Path
                    d={`M ${360 - w * 0.6} 0 Q ${360 - w * 0.48} 120 ${360 - w * 0.23} 216 Q ${360 - w * 0.38} 296 ${360 - w * 0.28} 368`}
                    fill="none"
                    stroke="#4A5D71"
                    strokeOpacity={0.38}
                    strokeWidth={1.2}
                  />

                  <Path
                    d={`M 360 360 Q ${360 - w * 0.27} 365 ${360 - w * 0.54} 362 L ${360 - w * 0.54} 371 Q ${360 - w * 0.27} 374 360 370 Z`}
                    fill={hasGradient ? `url(#tc-gold-${safeId})` : '#C89224'}
                    stroke="#6F4A0E"
                    strokeWidth={1}
                  />
                  <Path
                    d={`M 359 365 Q ${360 - w * 0.27} 369 ${360 - w * 0.53} 366`}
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
                        strokeWidth={1.65}
                        strokeLinecap="round"
                      />
                    ))}

                  <Path d={rightUpperScallop} fill="none" stroke="#EBC046" strokeWidth={2.4} strokeLinecap="round" />
                  <Path d={rightLowerScallop} fill="none" stroke="#EBC046" strokeWidth={2.4} strokeLinecap="round" />
                  <Path
                    d={`M ${360 - (w + 9)} 0 Q ${360 - (w - 5)} 114 ${360 - w * 0.39} 212 Q ${360 - w * 0.67} 298 ${360 - w * 0.53} 368`}
                    fill="none"
                    stroke="#A67418"
                    strokeWidth={1.75}
                  />

                  <Path
                    d={`M 360 206 Q ${360 - w * 0.21} 219 ${360 - w * 0.43} 212 L ${360 - w * 0.42} 224 Q ${360 - w * 0.2} 230 360 218 Z`}
                    fill={hasGradient ? `url(#tc-gold-${safeId})` : '#D9A434'}
                    stroke="#6F4A0E"
                    strokeWidth={1.15}
                  />
                  <Path
                    d={`M 358 211 Q ${360 - w * 0.2} 222 ${360 - w * 0.39} 216`}
                    fill="none"
                    stroke="#FFF1BE"
                    strokeOpacity={0.75}
                    strokeWidth={1}
                    strokeDasharray="3.5 2.5"
                  />
                  <Path
                    d={`M ${360 - w * 0.34} 221 Q ${360 - w * 0.39} 231 ${360 - w * 0.36} 242`}
                    fill="none"
                    stroke="#D69E28"
                    strokeWidth={1.9}
                    strokeLinecap="round"
                  />
                  {hasCircle && (
                    <Circle cx={360 - w * 0.36} cy={244} r={3} fill="#F2CA5A" stroke="#754E10" strokeWidth={1} />
                  )}
                  <Path
                    d={`M ${360 - w * 0.32} 247 L ${360 - w * 0.4} 247 L ${360 - w * 0.44} 266 Q ${360 - w * 0.36} 269 ${360 - w * 0.28} 266 Z`}
                    fill={hasGradient ? `url(#tc-gold-${safeId})` : '#D9A434'}
                    stroke="#754E10"
                    strokeWidth={0.95}
                  />
                </>
              )}

            {/* GRACEFUL CURVED DOUBLE-SWAG TOP PROSCENIUM VALANCE (matte slate-navy paper + warm gold rim) */}
            {hasPath &&
              wrapG(
                <>
                  <Path d="M 0 0 L 146 0 Q 74 72 0 62 Z" fill="#0D141C" fillOpacity={0.5} transform="translate(0, 7)" />
                  <Path d="M 360 0 L 214 0 Q 286 72 360 62 Z" fill="#0D141C" fillOpacity={0.5} transform="translate(0, 7)" />
                  <Path d="M 78 0 L 282 0 Q 180 84 78 0 Z" fill="#0D141C" fillOpacity={0.52} transform="translate(0, 8)" />

                  <Path d="M 0 0 L 146 0 Q 74 66 0 56 Z" fill="#1E2B38" stroke="#E0B03E" strokeWidth={3.5} />
                  <Path d="M 360 0 L 214 0 Q 286 66 360 56 Z" fill="#1E2B38" stroke="#E0B03E" strokeWidth={3.5} />
                  <Path d="M 0 0 L 122 0 Q 60 46 0 40 Z" fill="#2A3A4B" stroke="#16202B" strokeWidth={1.15} />
                  <Path d="M 360 0 L 238 0 Q 300 46 360 40 Z" fill="#2A3A4B" stroke="#16202B" strokeWidth={1.15} />
                  <Path d="M 0 0 L 96 0 Q 46 27 0 23 Z" fill="#34465A" stroke="#1C2733" strokeWidth={1} />
                  <Path d="M 360 0 L 264 0 Q 314 27 360 23 Z" fill="#34465A" stroke="#1C2733" strokeWidth={1} />

                  <Path d="M 78 0 L 282 0 Q 180 78 78 0 Z" fill="#253444" stroke="#EDC04A" strokeWidth={3.6} />
                  <Path d="M 102 0 L 258 0 Q 180 54 102 0 Z" fill="#304154" stroke="#18232F" strokeWidth={1.15} />
                  <Path d="M 128 0 L 232 0 Q 180 33 128 0 Z" fill="#3A4E63" stroke="#1F2C3B" strokeWidth={1} />
                </>
              )}

            {/* HANGING CUT-PAPER GOLD STARS ON THIN STRINGS + CONFETTI CURLS & 4-POINT SPARKLES */}
            {showStars &&
              wrapG(
                <>
                  {hasLine && hasPolygon && (
                    <>
                      {/* Left outer hanging star */}
                      <Line x1="24" y1="50" x2="24" y2="152" stroke="#F8DC88" strokeOpacity={0.78} strokeWidth={1.15} />
                      <Polygon points={STAR_POINTS(25.5, 162, 14.5, 6.4)} fill="#0C141C" fillOpacity={0.35} />
                      <Polygon points={STAR_POINTS(24, 160, 14.5, 6.4)} fill="#F6CA32" stroke="#8C5D12" strokeWidth={1.15} />
                      <Polygon points={STAR_POINTS(23.2, 158.8, 8.2, 3.6)} fill="#FFF4B8" fillOpacity={0.55} />

                      {/* Left inner shorter hanging star */}
                      <Line x1="76" y1="32" x2="76" y2="84" stroke="#F8DC88" strokeOpacity={0.74} strokeWidth={1.05} />
                      <Polygon points={STAR_POINTS(77.2, 94.5, 11.2, 5.0)} fill="#0C141C" fillOpacity={0.32} />
                      <Polygon points={STAR_POINTS(76, 93, 11.2, 5.0)} fill="#FFE066" stroke="#8C5D12" strokeWidth={1.05} />

                      {/* Right outer hanging star */}
                      <Line x1="336" y1="50" x2="336" y2="116" stroke="#F8DC88" strokeOpacity={0.78} strokeWidth={1.15} />
                      <Polygon points={STAR_POINTS(337.5, 126, 13.5, 6.0)} fill="#0C141C" fillOpacity={0.35} />
                      <Polygon points={STAR_POINTS(336, 124, 13.5, 6.0)} fill="#F6CA32" stroke="#8C5D12" strokeWidth={1.15} />
                      <Polygon points={STAR_POINTS(335.2, 122.8, 7.6, 3.3)} fill="#FFF4B8" fillOpacity={0.55} />
                    </>
                  )}

                  {/* Delicate asymmetric curling gold foil ribbon wisps & confetti flecks */}
                  {hasPath && (
                    <>
                      <Path d="M 64 232 Q 72 226 78 234 Q 70 238 64 232 Z" fill="#F6CA32" />
                      <Path d="M 86 286 Q 95 281 99 290 Q 91 294 86 286 Z" fill="#FFE488" />
                      <Path d="M 274 224 Q 284 219 288 228 Q 279 232 274 224 Z" fill="#FFE076" />
                      <Path d="M 296 274 Q 305 269 308 278 Q 300 282 296 274 Z" fill="#D9A32A" />
                      <Path d="M 48 294 Q 55 290 58 298 Q 51 301 48 294 Z" fill="#F6CA32" />
                      <Path d="M 256 328 Q 264 323 268 331 Q 260 335 256 328 Z" fill="#F7D672" />
                      <Path d="M 60 184 Q 70 190 64 202 Q 59 210 68 216" fill="none" stroke="#F7D878" strokeWidth={2.2} strokeLinecap="round" strokeOpacity={0.86} />
                      <Path d="M 300 188 Q 290 196 296 208 Q 301 216 292 223" fill="none" stroke="#F6CA32" strokeWidth={2.2} strokeLinecap="round" strokeOpacity={0.86} />
                    </>
                  )}

                  {/* Crisp paper-cut 4-point star sparkles & tumbling gold foil diamonds */}
                  {hasPolygon && (
                    <>
                      <Polygon points={DIAMOND_POINTS(104, 212, 8)} fill="#FFF0AE" />
                      <Polygon points={DIAMOND_POINTS(258, 196, 7.5)} fill="#FFF0AE" />
                      <Polygon points={DIAMOND_POINTS(278, 308, 7)} fill="#F5D376" />
                      <Polygon points={DIAMOND_POINTS(82, 326, 6.5)} fill="#F6CA32" />
                      <Polygon points={DIAMOND_POINTS(292, 150, 5.5)} fill="#F5D376" />
                      <Polygon points={DIAMOND_POINTS(54, 256, 5)} fill="#FFF0AE" />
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

      {/* Subtle fibrous matte paper grain layered OVER the curtains so drapes read like physical paper, not shiny plastic */}
      {textured && !textureOverlay && (
        <PaperTextureLayer tone="navy" opacity={0.32} blendMode="soft-light" />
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
