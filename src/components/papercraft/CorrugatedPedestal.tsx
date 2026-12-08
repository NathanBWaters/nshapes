import React, { useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Defs, Ellipse, Line, LinearGradient, Path, Rect, Stop, Svg } from 'react-native-svg';
import { PAPER } from '@/utils/colors';

export type CorrugatedPedestalVariant = 'round' | 'tile';

export interface CorrugatedPedestalProps {
  /** `'round'` for Adventure Map discs, `'tile'` for Summit Map beveled platforms. Defaults to `'round'`. */
  variant?: CorrugatedPedestalVariant;
  /** Platform width in px. Defaults to `88` (`round`) or `96` (`tile`). */
  width?: number;
  /** Platform surface height in px. Defaults to `36` (`round`) or `44` (`tile`). */
  height?: number;
  /** Visible fluted corrugated-cardboard rim thickness in px. Defaults to `11`. */
  depth?: number;
  /** Top cardstock fill color. Defaults to `PAPER.cream` (or muted kraft when `locked`). */
  topColor?: string;
  /** Accent ring color (highlights the active/current stage in sunny gold when `active` is true). */
  accentColor?: string;
  /** Render a stitched dashed rim on the top pad. Defaults to `true`. */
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

/**
 * 3D corrugated-cardboard stage pedestal with ribbed kraft fluted side walls,
 * matte cream top surface, stitched rim, and warm grounded tabletop shadow.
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
  const shadowPad = 8;
  const totalH = surfaceH + depth + shadowPad;

  const resolvedTop =
    topColor ?? (locked ? PAPER.kraftLight : active ? '#FFF9E3' : PAPER.cream);
  const resolvedRim =
    accentColor ?? (active ? PAPER.gold : locked ? PAPER.kraftDark : PAPER.kraft);
  const resolvedStroke = active ? PAPER.goldEdge : PAPER.kraftRim;

  const fluteCount = Math.max(8, Math.round(width / 6.2));
  const hasGradient = Boolean(Defs && LinearGradient && Stop);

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
      <Svg
        width={width}
        height={totalH}
        viewBox={`0 0 ${width} ${totalH}`}
        style={styles.svgBase}
      >
        {hasGradient && (
          <Defs>
            <LinearGradient id={`cp-top-${safeId}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={locked ? '0.18' : '0.55'} />
              <Stop offset="1" stopColor={PAPER.kraft} stopOpacity={locked ? '0.28' : '0.14'} />
            </LinearGradient>
            <LinearGradient id={`cp-wall-${safeId}`} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={PAPER.corrugatedDark} />
              <Stop offset="0.22" stopColor={PAPER.kraftDark} />
              <Stop offset="0.52" stopColor={PAPER.kraft} />
              <Stop offset="0.82" stopColor={PAPER.kraftDark} />
              <Stop offset="1" stopColor={PAPER.corrugatedDark} />
            </LinearGradient>
          </Defs>
        )}

        {variant === 'round' ? (
          (() => {
            const cx = width / 2;
            const rx = width / 2 - 2;
            const ry = surfaceH / 2 - 1;
            const topCy = ry + 1;
            const botCy = topCy + depth;

            // Arc path for cylinder side wall
            const wallPath = [
              `M ${cx - rx} ${topCy}`,
              `L ${cx - rx} ${botCy}`,
              `A ${rx} ${ry} 0 0 0 ${cx + rx} ${botCy}`,
              `L ${cx + rx} ${topCy}`,
              `A ${rx} ${ry} 0 0 1 ${cx - rx} ${topCy}`,
              'Z',
            ].join(' ');

            return (
              <>
                {/* Grounded sepia drop shadow */}
                <Ellipse
                  cx={cx}
                  cy={botCy + 3.5}
                  rx={rx * 0.98}
                  ry={ry * 0.96}
                  fill={PAPER.ink}
                  fillOpacity={active ? 0.28 : 0.22}
                />

                {/* Corrugated kraft cylinder side wall */}
                <Path
                  d={wallPath}
                  fill={hasGradient ? `url(#cp-wall-${safeId})` : PAPER.kraftDark}
                  stroke={PAPER.corrugatedDark}
                  strokeWidth={1.3}
                />

                {/* Ribbed corrugated flutes along curved front edge */}
                {Array.from({ length: fluteCount }).map((_, idx) => {
                  const t = (idx + 0.5) / fluteCount;
                  const theta = Math.PI * (0.06 + t * 0.88);
                  const fx = cx - Math.cos(theta) * (rx - 1.5);
                  const yTop = topCy + Math.sin(theta) * ry;
                  const yBot = botCy + Math.sin(theta) * ry;
                  return (
                    <Line
                      key={idx}
                      x1={fx}
                      y1={yTop + 0.8}
                      x2={fx}
                      y2={yBot - 0.8}
                      stroke={idx % 2 === 0 ? PAPER.corrugatedDark : PAPER.corrugated}
                      strokeWidth={idx % 2 === 0 ? 2 : 1.3}
                      strokeOpacity={0.78}
                    />
                  );
                })}

                {/* Outer kraft/gold liner bevel */}
                <Ellipse
                  cx={cx}
                  cy={topCy}
                  rx={rx}
                  ry={ry}
                  fill={resolvedRim}
                  stroke={resolvedStroke}
                  strokeWidth={1.5}
                />

                {/* Inner raised matte cream cardstock pad */}
                <Ellipse
                  cx={cx}
                  cy={topCy - 0.5}
                  rx={Math.max(4, rx - 4)}
                  ry={Math.max(3, ry - 2.6)}
                  fill={resolvedTop}
                />
                {hasGradient && (
                  <Ellipse
                    cx={cx}
                    cy={topCy - 0.5}
                    rx={Math.max(4, rx - 4)}
                    ry={Math.max(3, ry - 2.6)}
                    fill={`url(#cp-top-${safeId})`}
                  />
                )}

                {/* Optional saddle-stitched ring */}
                {stitched && (
                  <Ellipse
                    cx={cx}
                    cy={topCy - 0.5}
                    rx={Math.max(4, rx - 6.5)}
                    ry={Math.max(3, ry - 4.4)}
                    fill="none"
                    stroke={active ? PAPER.goldEdge : PAPER.stitchDark}
                    strokeWidth={1.1}
                    strokeDasharray="3.5 3"
                  />
                )}
              </>
            );
          })()
        ) : (
          (() => {
            const padX = 2;
            const r = 10;
            const innerW = width - padX * 2;
            const topY = 1;
            const wallTopY = topY + surfaceH - r;

            return (
              <>
                {/* Grounded tabletop cast shadow */}
                <Rect
                  x={padX + 1}
                  y={topY + depth + 4}
                  width={innerW - 2}
                  height={surfaceH}
                  rx={r}
                  fill={PAPER.ink}
                  fillOpacity={active ? 0.28 : 0.21}
                />

                {/* Corrugated rectangular base wall */}
                <Rect
                  x={padX}
                  y={topY + depth}
                  width={innerW}
                  height={surfaceH}
                  rx={r}
                  fill={hasGradient ? `url(#cp-wall-${safeId})` : PAPER.kraftDark}
                  stroke={PAPER.corrugatedDark}
                  strokeWidth={1.4}
                />

                {/* Ribbed corrugated flutes across lower front face */}
                {Array.from({ length: fluteCount }).map((_, idx) => {
                  const fx = padX + 6 + (idx / Math.max(1, fluteCount - 1)) * (innerW - 12);
                  return (
                    <Line
                      key={idx}
                      x1={fx}
                      y1={wallTopY + r - 1}
                      x2={fx}
                      y2={topY + surfaceH + depth - 1.5}
                      stroke={idx % 2 === 0 ? PAPER.corrugatedDark : PAPER.corrugated}
                      strokeWidth={idx % 2 === 0 ? 2.1 : 1.3}
                      strokeOpacity={0.76}
                    />
                  );
                })}

                {/* Outer beveled rim */}
                <Rect
                  x={padX}
                  y={topY}
                  width={innerW}
                  height={surfaceH}
                  rx={r}
                  fill={resolvedRim}
                  stroke={resolvedStroke}
                  strokeWidth={1.5}
                />

                {/* Top cardstock plate */}
                <Rect
                  x={padX + 3.5}
                  y={topY + 3}
                  width={Math.max(4, innerW - 7)}
                  height={Math.max(4, surfaceH - 6)}
                  rx={Math.max(4, r - 3)}
                  fill={resolvedTop}
                />
                {hasGradient && (
                  <Rect
                    x={padX + 3.5}
                    y={topY + 3}
                    width={Math.max(4, innerW - 7)}
                    height={Math.max(4, surfaceH - 6)}
                    rx={Math.max(4, r - 3)}
                    fill={`url(#cp-top-${safeId})`}
                  />
                )}

                {/* Stitched inner frame */}
                {stitched && (
                  <Rect
                    x={padX + 6}
                    y={topY + 5.5}
                    width={Math.max(4, innerW - 12)}
                    height={Math.max(4, surfaceH - 11)}
                    rx={Math.max(3, r - 5)}
                    fill="none"
                    stroke={active ? PAPER.goldEdge : PAPER.stitchDark}
                    strokeWidth={1.1}
                    strokeDasharray="4 3"
                  />
                )}
              </>
            );
          })()
        )}
      </Svg>

      {/* Content perched centered above the pedestal top */}
      {children ? (
        <View style={[styles.contentOverlay, { bottom: depth + shadowPad + surfaceH * 0.28 }]}>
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
