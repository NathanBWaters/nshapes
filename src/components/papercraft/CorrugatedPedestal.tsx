import React, { useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  Defs,
  Ellipse,
  Line,
  LinearGradient,
  Path,
  Polygon,
  Stop,
  Svg,
} from 'react-native-svg';
import { PAPER } from '@/utils/colors';

export type CorrugatedPedestalVariant = 'round' | 'tile';

export interface CorrugatedPedestalProps {
  /** `'round'` for Adventure Map discs, `'tile'` for Summit Map corner-notched cardstock plaques. Defaults to `'round'`. */
  variant?: CorrugatedPedestalVariant;
  /** Platform width in px. Defaults to `88` (`round`) or `96` (`tile`). */
  width?: number;
  /** Platform surface height in px. Defaults to `36` (`round`) or `44` (`tile`). */
  height?: number;
  /** Cylindrical corrugated side height in px for `'round'` pedestals. Defaults to `11`. */
  depth?: number;
  /** Top cardstock fill color. Defaults to muted warm cream `#F5EBD4` (or muted kraft when `locked`). */
  topColor?: string;
  /** Accent ring / border color (highlights the active stage in honey-gold when `active` is true). */
  accentColor?: string;
  /** Render a fine 1px dashed stitched rim on the top pad. Defaults to `true`. */
  stitched?: boolean;
  /** Highlight the pedestal as the active playable stage (warm golden rim). */
  active?: boolean;
  /** Muted desaturated kraft appearance for locked nodes. */
  locked?: boolean;
  /** Standee, icon, or badge perched centered on top of the pedestal. */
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

/** Builds an 8-vertex corner-notched cardstock plaque polygon (`t4_out_02.jpg`). */
function notchedPlaquePoints(x: number, y: number, w: number, h: number, cut: number): string {
  const c = Math.max(3, Math.min(cut, Math.min(w, h) * 0.28));
  return [
    `${(x + c).toFixed(1)},${y.toFixed(1)}`,
    `${(x + w - c).toFixed(1)},${y.toFixed(1)}`,
    `${(x + w).toFixed(1)},${(y + c).toFixed(1)}`,
    `${(x + w).toFixed(1)},${(y + h - c).toFixed(1)}`,
    `${(x + w - c).toFixed(1)},${(y + h).toFixed(1)}`,
    `${(x + c).toFixed(1)},${(y + h).toFixed(1)}`,
    `${x.toFixed(1)},${(y + h - c).toFixed(1)}`,
    `${x.toFixed(1)},${(y + c).toFixed(1)}`,
  ].join(' ');
}

/**
 * 3D papercraft stage pedestal:
 * - `'round'`: chunky corrugated cardboard cylinder (~14–15px wall) with rich alternating
 *   warm dark-brown `#5E3E22` / sunlit-tan `#C99D68` vertical flutes, dark kraft rim ring,
 *   muted cream `#F5EBD4` top disc, fine 1px inner stitch, and deep warm-olive ground shadow.
 * - `'tile'`: corner-notched cardstock room plaque with chunky 4px solid warm-kraft bottom
 *   bevel (zero noisy stripes), fine 1px dashed inner stitch, and soft cast drop shadow.
 */
export const CorrugatedPedestal: React.FC<CorrugatedPedestalProps> = ({
  variant = 'round',
  width: widthProp,
  height: heightProp,
  depth = 11,
  topColor,
  accentColor,
  stitched = true,
  active = false,
  locked = false,
  children,
  style,
  testID,
}) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const width = widthProp ?? (variant === 'round' ? 88 : 96);
  const surfaceH = heightProp ?? (variant === 'round' ? 36 : 44);

  const isRound = variant === 'round';
  const effectiveDepth = isRound ? Math.max(14, Math.round(depth * 1.3)) : 4;
  const shadowPad = isRound ? 11 : 7;
  const totalH = surfaceH + effectiveDepth + shadowPad;

  const resolvedTop =
    topColor ?? (locked ? PAPER.kraftLight : active ? '#FAF0D6' : '#F5EBD4');
  const resolvedRim =
    accentColor ?? (active ? PAPER.gold : locked ? '#BFA37A' : '#D5BA92');
  const resolvedStroke = active ? PAPER.goldEdge : '#765532';
  const tileBevelColor = active ? PAPER.goldEdge : locked ? '#876C4C' : '#96744B';

  const fluteCount = Math.max(12, Math.round(width / 5.4));
  const hasSvg = isSvgEl(Svg);
  const hasGradient = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);
  const hasEllipse = isSvgEl(Ellipse);
  const hasPath = isSvgEl(Path);
  const hasLine = isSvgEl(Line);
  const hasPolygon = isSvgEl(Polygon);

  return (
    <View
      testID={testID}
      style={[
        styles.wrap,
        {
          width,
          minHeight: totalH,
        },
        style,
      ]}
    >
      {/* Pedestal 3D SVG base */}
      {hasSvg && (
        <Svg
          width={width}
          height={totalH}
          viewBox={`0 0 ${width} ${totalH}`}
          style={styles.svgBase}
        >
          {hasGradient && (
            <Defs>
              {/* Soft overhead paper light across top cardstock face */}
              <LinearGradient id={`cp-top-${safeId}`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#FFFDF5" stopOpacity={locked ? '0.16' : '0.48'} />
                <Stop offset="0.6" stopColor="#FFFDF5" stopOpacity="0.04" />
                <Stop offset="1" stopColor={PAPER.kraftRim} stopOpacity={locked ? '0.24' : '0.12'} />
              </LinearGradient>
              {/* Rich horizontal left-to-right cylindrical shading: sunlit tan #C99D68 -> dark umber #5E3E22 */}
              <LinearGradient id={`cp-cyl-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#9C7346" />
                <Stop offset="0.22" stopColor="#C99D68" />
                <Stop offset="0.5" stopColor="#B88B56" />
                <Stop offset="0.78" stopColor="#825A34" />
                <Stop offset="1" stopColor="#5E3E22" />
              </LinearGradient>
              {/* Warm sunlit kraft bevel lip */}
              <LinearGradient id={`cp-lip-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#BA9260" />
                <Stop offset="0.3" stopColor="#E4C698" />
                <Stop offset="0.72" stopColor="#A67D4F" />
                <Stop offset="1" stopColor="#6D4B2A" />
              </LinearGradient>
            </Defs>
          )}

          {isRound ? (
            (() => {
              const cx = width / 2;
              const rx = width / 2 - 2.5;
              const ry = surfaceH / 2 - 1.5;
              const topCy = ry + 1.5;
              const midCy = topCy + effectiveDepth * 0.52;
              const botCy = topCy + effectiveDepth;

              const wallPath = [
                `M ${cx - rx} ${topCy}`,
                `L ${cx - rx} ${botCy}`,
                `A ${rx} ${ry} 0 0 0 ${cx + rx} ${botCy}`,
                `L ${cx + rx} ${topCy}`,
                `A ${rx} ${ry} 0 0 1 ${cx - rx} ${topCy}`,
                'Z',
              ].join(' ');

              const midLinerPath = `M ${cx - rx + 0.7} ${midCy} A ${rx - 0.7} ${ry} 0 0 0 ${cx + rx - 0.7} ${midCy}`;
              const botLinerPath = `M ${cx - rx + 0.5} ${botCy - 0.5} A ${rx - 0.5} ${ry} 0 0 0 ${cx + rx - 0.5} ${botCy - 0.5}`;

              return (
                <>
                  {/* Deeper warm-olive elliptical cast ground shadow anchoring cake to meadow */}
                  {hasEllipse && (
                    <>
                      <Ellipse
                        cx={cx + 2.2}
                        cy={botCy + 5.8}
                        rx={rx * 1.1}
                        ry={ry * 1.08}
                        fill="#353414"
                        fillOpacity={active ? 0.2 : 0.16}
                      />
                      <Ellipse
                        cx={cx + 1.2}
                        cy={botCy + 3.4}
                        rx={rx * 1.0}
                        ry={ry * 0.96}
                        fill="#2E2D11"
                        fillOpacity={active ? 0.34 : 0.28}
                      />
                    </>
                  )}

                  {/* Chunky horizontally shaded corrugated cardboard cylinder wall */}
                  {hasPath && (
                    <Path
                      d={wallPath}
                      fill={hasGradient ? `url(#cp-cyl-${safeId})` : '#9E7548'}
                      stroke="#5E3E22"
                      strokeWidth={1.35}
                    />
                  )}

                  {/* Rich alternating warm dark-brown #5E3E22 & sunlit-tan #C99D68 vertical flutes */}
                  {hasLine &&
                    Array.from({ length: fluteCount }).map((_, idx) => {
                      const t = (idx + 0.5) / fluteCount;
                      const theta = Math.PI * (0.04 + t * 0.92);
                      const fx = cx - Math.cos(theta) * (rx - 1.2);
                      const yTop = topCy + Math.sin(theta) * ry;
                      const yBot = botCy + Math.sin(theta) * ry;
                      const isValley = idx % 2 === 0;
                      const valleyOpacity = 0.62 + t * 0.22;
                      return (
                        <Line
                          key={idx}
                          x1={fx}
                          y1={yTop + 0.8}
                          x2={fx}
                          y2={yBot - 1}
                          stroke={isValley ? '#5E3E22' : '#E9CEA0'}
                          strokeWidth={isValley ? 2.1 : 1.2}
                          strokeOpacity={isValley ? valleyOpacity : 0.58}
                        />
                      );
                    })}

                  {/* Mid-ply cardboard liner band & crisp lower kraft collar lip */}
                  {hasPath && (
                    <>
                      <Path
                        d={midLinerPath}
                        fill="none"
                        stroke="#DFC294"
                        strokeWidth={1.55}
                        strokeOpacity={0.78}
                      />
                      <Path
                        d={botLinerPath}
                        fill="none"
                        stroke={hasGradient ? `url(#cp-lip-${safeId})` : '#B89262'}
                        strokeWidth={1.9}
                      />
                    </>
                  )}

                  {/* Crisp dark-kraft outer rim ring + muted cream top disc */}
                  {hasEllipse && (
                    <>
                      <Ellipse
                        cx={cx}
                        cy={topCy}
                        rx={rx}
                        ry={ry}
                        fill={resolvedRim}
                        stroke={resolvedStroke}
                        strokeWidth={1.5}
                      />
                      <Ellipse
                        cx={cx}
                        cy={topCy + 0.4}
                        rx={Math.max(5, rx - 3.2)}
                        ry={Math.max(3.5, ry - 2.1)}
                        fill="#5E3E22"
                        fillOpacity={0.22}
                      />
                      <Ellipse
                        cx={cx}
                        cy={topCy - 0.65}
                        rx={Math.max(4, rx - 4.2)}
                        ry={Math.max(3, ry - 2.8)}
                        fill={resolvedTop}
                        stroke={active ? PAPER.goldDark : '#CBB694'}
                        strokeWidth={0.9}
                      />
                      {hasGradient && (
                        <Ellipse
                          cx={cx}
                          cy={topCy - 0.65}
                          rx={Math.max(4, rx - 4.2)}
                          ry={Math.max(3, ry - 2.8)}
                          fill={`url(#cp-top-${safeId})`}
                        />
                      )}
                      {stitched && (
                        <Ellipse
                          cx={cx}
                          cy={topCy - 0.65}
                          rx={Math.max(4, rx - 6.8)}
                          ry={Math.max(3, ry - 4.5)}
                          fill="none"
                          stroke={active ? PAPER.goldEdge : '#B09673'}
                          strokeWidth={1}
                          strokeDasharray="3.5 3"
                        />
                      )}
                    </>
                  )}
                </>
              );
            })()
          ) : (
            (() => {
              // Corner-notched cardstock room plaque (4px solid warm-kraft bottom bevel + cast shadow, ZERO vertical stripes!)
              const padX = 2;
              const innerW = width - padX * 2;
              const topY = 1;
              const cut = Math.max(5, Math.min(7.5, Math.round(surfaceH * 0.16)));

              return (
                <>
                  {hasPolygon && (
                    <>
                      {/* Soft grounded 2-layer cast shadow matching exact corner-notched plaque */}
                      <Polygon
                        points={notchedPlaquePoints(padX + 1, topY + effectiveDepth + 3.4, innerW - 2, surfaceH, cut)}
                        fill={PAPER.ink}
                        fillOpacity={active ? 0.22 : 0.16}
                      />
                      <Polygon
                        points={notchedPlaquePoints(padX + 1, topY + effectiveDepth + 1.6, innerW - 2, surfaceH, cut)}
                        fill={PAPER.ink}
                        fillOpacity={active ? 0.26 : 0.2}
                      />

                      {/* Chunky 4px solid warm-kraft bottom thickness bevel */}
                      <Polygon
                        points={notchedPlaquePoints(padX, topY + effectiveDepth, innerW, surfaceH, cut)}
                        fill={tileBevelColor}
                        stroke={resolvedStroke}
                        strokeWidth={1.2}
                        strokeLinejoin="round"
                      />

                      {/* Outer corner-notched kraft/gold rim */}
                      <Polygon
                        points={notchedPlaquePoints(padX, topY, innerW, surfaceH, cut)}
                        fill={resolvedRim}
                        stroke={resolvedStroke}
                        strokeWidth={1.3}
                        strokeLinejoin="round"
                      />

                      {/* Inset beveled colored-paper plaque face */}
                      <Polygon
                        points={notchedPlaquePoints(padX + 2.6, topY + 2.2, Math.max(4, innerW - 5.2), Math.max(4, surfaceH - 4.4), Math.max(3.5, cut - 1.4))}
                        fill={resolvedTop}
                        stroke={active ? PAPER.goldDark : 'rgba(54, 41, 32, 0.14)'}
                        strokeWidth={0.85}
                        strokeLinejoin="round"
                      />
                      {hasGradient && (
                        <Polygon
                          points={notchedPlaquePoints(padX + 2.6, topY + 2.2, Math.max(4, innerW - 5.2), Math.max(4, surfaceH - 4.4), Math.max(3.5, cut - 1.4))}
                          fill={`url(#cp-top-${safeId})`}
                        />
                      )}

                      {/* Subtle 1px dashed inner stitch */}
                      {stitched && (
                        <Polygon
                          points={notchedPlaquePoints(padX + 5.2, topY + 4.6, Math.max(4, innerW - 10.4), Math.max(4, surfaceH - 9.2), Math.max(2.8, cut - 2.6))}
                          fill="none"
                          stroke={active ? PAPER.goldEdge : '#B09876'}
                          strokeWidth={1}
                          strokeDasharray="3.5 3"
                          strokeLinejoin="round"
                        />
                      )}
                    </>
                  )}
                </>
              );
            })()
          )}
        </Svg>
      )}

      {/* Content perched centered above the pedestal top */}
      {children ? (
        <View
          style={[
            styles.contentOverlay,
            { bottom: effectiveDepth + shadowPad + (isRound ? surfaceH * 0.28 : surfaceH * 0.16) },
          ]}
        >
          {children}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  svgBase: {
    pointerEvents: 'none',
  },
  contentOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'flex-end',
    zIndex: 4,
  },
});

export default CorrugatedPedestal;
