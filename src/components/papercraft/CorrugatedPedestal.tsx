import React, { useId } from 'react';
import { Image, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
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
import { NB3_ASSETS, NB3_METRICS } from './nb3Assets';
import { PaperTextureLayer } from '@/utils/paperTextures';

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
  /** Top cardstock fill color. Defaults to sunlit warm cream `#FAF5E8` (or muted kraft when `locked`). */
  topColor?: string;
  /** Accent ring / border color (highlights the active stage in Sunny Yellow when `active` is true). */
  accentColor?: string;
  /** Render a fine 1px dashed stitched rim on the top pad. Defaults to `true`. */
  stitched?: boolean;
  /** Highlight the pedestal as the active playable stage (warm sunlit golden rim). */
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

/** Builds an 8-vertex corner-notched cardstock plaque polygon (`13-summit-map`). */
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

/** Builds a CSS `clip-path: polygon(...)` matching the corner-notched cardstock cap. */
function notchedPlaqueCssClip(cutPx: number): string {
  const c = `${cutPx.toFixed(1)}px`;
  return `polygon(${c} 0%, calc(100% - ${c}) 0%, 100% ${c}, 100% calc(100% - ${c}), calc(100% - ${c}) 100%, ${c} 100%, 0% calc(100% - ${c}), 0% ${c})`;
}

/**
 * 3D papercraft stage pedestal:
 * - `'round'`: chunky 3D cylindrical corrugated cardboard disc with clearly legible
 *   warm brown vertical flutes (sunlit tan ridges + toasted chestnut grooves, never stark
 *   black stripes), sunlit cream cardstock top deck with subtle grain & dashed stitch,
 *   and grounded 2-layer warm elliptical cast shadow.
 * - `'tile'`: thick corner-notched kraft cardboard room plaque with 4.5px warm cardboard
 *   ledge, matte fibrous construction-paper cap (`PaperTextureLayer`), fine 1px dashed
 *   inner stitch, and soft cast drop shadow.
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
  const effectiveDepth = isRound ? Math.max(14, Math.round(depth * 1.32)) : 4.5;
  const shadowPad = isRound ? 11 : 7;
  const totalH = surfaceH + effectiveDepth + shadowPad;

  // For round Adventure Map pedestals, render the genuine Nano Banana 3 corrugated cardboard
  // disc assets (`map-pedestal-gold`, `map-pedestal-locked`, `map-pedestal-cream`) directly!
  if (isRound) {
    const pedestalSource = active
      ? NB3_ASSETS.mapPedestalGold
      : locked
        ? NB3_ASSETS.mapPedestalLocked
        : NB3_ASSETS.mapPedestalCream;
    const pedestalAspect = active
      ? NB3_METRICS.pedestalGoldAspect
      : NB3_METRICS.pedestalCreamAspect;
    // Slight width overhang accommodates the baked elliptical ground shadow around the cylinder
    const imgW = Math.round(width * 1.15);
    const imgH = Math.round(imgW / pedestalAspect);
    const standeeBottom = Math.round(imgH * 0.43);

    return (
      <View
        testID={testID}
        style={[
          styles.wrap,
          {
            width,
            minHeight: Math.max(totalH, imgH),
          },
          style,
        ]}
      >
        <Image
          source={pedestalSource}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
          style={{ width: imgW, height: imgH }}
        />
        {children ? (
          <View style={[styles.contentOverlay, { bottom: standeeBottom }]}>
            {children}
          </View>
        ) : null}
      </View>
    );
  }

  const resolvedTop =
    topColor ?? (locked ? PAPER.kraftLight : active ? '#FFF5D2' : PAPER.cream);
  const resolvedRim =
    accentColor ?? (active ? PAPER.gold : locked ? '#BEA178' : '#D8BD92');
  const resolvedStroke = active ? PAPER.goldEdge : '#765632';
  const tileBevelColor = active ? PAPER.goldEdge : locked ? '#8A6E4D' : '#9A774C';

  const fluteCount = Math.max(14, Math.round(width / 4.8));
  const hasSvg = isSvgEl(Svg);
  const hasGradient = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);
  const hasEllipse = isSvgEl(Ellipse);
  const hasPath = isSvgEl(Path);
  const hasLine = isSvgEl(Line);
  const hasPolygon = isSvgEl(Polygon);

  const tilePadX = 2;
  const tileTopY = 1;
  const tileCut = Math.max(5, Math.min(7.5, Math.round(surfaceH * 0.16)));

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
                <Stop offset="0" stopColor="#FFFDF6" stopOpacity={locked ? '0.18' : '0.52'} />
                <Stop offset="0.58" stopColor="#FFFDF6" stopOpacity="0.05" />
                <Stop offset="1" stopColor={PAPER.kraftRim} stopOpacity={locked ? '0.22' : '0.12'} />
              </LinearGradient>
              {/* Warm sunlit-to-chestnut cylindrical cardboard shading */}
              <LinearGradient id={`cp-cyl-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#A67E50" />
                <Stop offset="0.24" stopColor="#D3AD7C" />
                <Stop offset="0.52" stopColor="#BE9462" />
                <Stop offset="0.78" stopColor="#926A3E" />
                <Stop offset="1" stopColor="#6E4D2C" />
              </LinearGradient>
              {/* Warm sunlit kraft bevel lip */}
              <LinearGradient id={`cp-lip-${safeId}`} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#C19866" />
                <Stop offset="0.3" stopColor="#E9CE9F" />
                <Stop offset="0.72" stopColor="#AF8555" />
                <Stop offset="1" stopColor="#775431" />
              </LinearGradient>
            </Defs>
          )}

          {isRound ? (
            (() => {
              const cx = width / 2;
              const rx = width / 2 - 2.5;
              const ry = surfaceH / 2 - 1.5;
              const topCy = ry + 1.5;
              const midCy = topCy + effectiveDepth * 0.5;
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
                  {/* Warm grounded 2-layer elliptical meadow cast shadow */}
                  {hasEllipse && (
                    <>
                      <Ellipse
                        cx={cx + 2}
                        cy={botCy + 5.8}
                        rx={rx * 1.1}
                        ry={ry * 1.08}
                        fill="#3B3318"
                        fillOpacity={active ? 0.22 : 0.17}
                      />
                      <Ellipse
                        cx={cx + 1.1}
                        cy={botCy + 3.2}
                        rx={rx * 1.01}
                        ry={ry * 0.96}
                        fill="#2E2712"
                        fillOpacity={active ? 0.34 : 0.28}
                      />
                    </>
                  )}

                  {/* Chunky horizontally shaded corrugated cardboard cylinder wall */}
                  {hasPath && (
                    <Path
                      d={wallPath}
                      fill={hasGradient ? `url(#cp-cyl-${safeId})` : '#A87F52'}
                      stroke="#684928"
                      strokeWidth={1.3}
                    />
                  )}

                  {/* Clearly legible warm brown alternating corrugated vertical flutes (ridge + valley pair) */}
                  {hasLine &&
                    Array.from({ length: fluteCount }).map((_, idx) => {
                      const t = (idx + 0.5) / fluteCount;
                      const theta = Math.PI * (0.04 + t * 0.92);
                      const fx = cx - Math.cos(theta) * (rx - 1.1);
                      const yTop = topCy + Math.sin(theta) * ry;
                      const yBot = botCy + Math.sin(theta) * ry;
                      const isValley = idx % 2 === 0;
                      const shadeFactor = 0.52 + t * 0.28;
                      return (
                        <Line
                          key={idx}
                          x1={fx}
                          y1={yTop + 0.7}
                          x2={fx}
                          y2={yBot - 0.9}
                          stroke={isValley ? '#644424' : '#EED5A8'}
                          strokeWidth={isValley ? 2.15 : 1.35}
                          strokeOpacity={isValley ? shadeFactor : 0.66}
                        />
                      );
                    })}

                  {/* Mid-ply cardboard liner & sunlit lower kraft collar lip */}
                  {hasPath && (
                    <>
                      <Path
                        d={midLinerPath}
                        fill="none"
                        stroke="#E3C79A"
                        strokeWidth={1.45}
                        strokeOpacity={0.74}
                      />
                      <Path
                        d={botLinerPath}
                        fill="none"
                        stroke={hasGradient ? `url(#cp-lip-${safeId})` : '#BE9664'}
                        strokeWidth={1.9}
                      />
                    </>
                  )}

                  {/* Crisp kraft outer rim ring + sunlit cream cardstock top deck */}
                  {hasEllipse && (
                    <>
                      <Ellipse
                        cx={cx}
                        cy={topCy}
                        rx={rx}
                        ry={ry}
                        fill={resolvedRim}
                        stroke={resolvedStroke}
                        strokeWidth={1.45}
                      />
                      <Ellipse
                        cx={cx}
                        cy={topCy + 0.45}
                        rx={Math.max(5, rx - 3.1)}
                        ry={Math.max(3.5, ry - 2.0)}
                        fill="#644424"
                        fillOpacity={0.2}
                      />
                      <Ellipse
                        cx={cx}
                        cy={topCy - 0.65}
                        rx={Math.max(4, rx - 4.1)}
                        ry={Math.max(3, ry - 2.7)}
                        fill={resolvedTop}
                        stroke={active ? PAPER.goldDark : '#CBB694'}
                        strokeWidth={0.95}
                      />
                      {hasGradient && (
                        <Ellipse
                          cx={cx}
                          cy={topCy - 0.65}
                          rx={Math.max(4, rx - 4.1)}
                          ry={Math.max(3, ry - 2.7)}
                          fill={`url(#cp-top-${safeId})`}
                        />
                      )}
                      {stitched && (
                        <Ellipse
                          cx={cx}
                          cy={topCy - 0.65}
                          rx={Math.max(4, rx - 6.7)}
                          ry={Math.max(3, ry - 4.4)}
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
              const innerW = width - tilePadX * 2;
              return (
                <>
                  {hasPolygon && (
                    <>
                      {/* Soft grounded 2-layer cast shadow matching exact corner-notched plaque */}
                      <Polygon
                        points={notchedPlaquePoints(tilePadX + 1, tileTopY + effectiveDepth + 3.4, innerW - 2, surfaceH, tileCut)}
                        fill={PAPER.ink}
                        fillOpacity={active ? 0.24 : 0.17}
                      />
                      <Polygon
                        points={notchedPlaquePoints(tilePadX + 1, tileTopY + effectiveDepth + 1.5, innerW - 2, surfaceH, tileCut)}
                        fill={PAPER.ink}
                        fillOpacity={active ? 0.28 : 0.22}
                      />

                      {/* Chunky 4.5px solid warm-kraft cardboard bottom thickness bevel */}
                      <Polygon
                        points={notchedPlaquePoints(tilePadX, tileTopY + effectiveDepth, innerW, surfaceH, tileCut)}
                        fill={tileBevelColor}
                        stroke={resolvedStroke}
                        strokeWidth={1.2}
                        strokeLinejoin="round"
                      />

                      {/* Outer corner-notched kraft/gold rim */}
                      <Polygon
                        points={notchedPlaquePoints(tilePadX, tileTopY, innerW, surfaceH, tileCut)}
                        fill={resolvedRim}
                        stroke={resolvedStroke}
                        strokeWidth={1.3}
                        strokeLinejoin="round"
                      />

                      {/* Inset beveled colored construction-paper plaque face */}
                      <Polygon
                        points={notchedPlaquePoints(tilePadX + 2.6, tileTopY + 2.2, Math.max(4, innerW - 5.2), Math.max(4, surfaceH - 4.4), Math.max(3.5, tileCut - 1.4))}
                        fill={resolvedTop}
                        stroke={active ? PAPER.goldDark : 'rgba(54, 41, 32, 0.14)'}
                        strokeWidth={0.85}
                        strokeLinejoin="round"
                      />
                      {hasGradient && (
                        <Polygon
                          points={notchedPlaquePoints(tilePadX + 2.6, tileTopY + 2.2, Math.max(4, innerW - 5.2), Math.max(4, surfaceH - 4.4), Math.max(3.5, tileCut - 1.4))}
                          fill={`url(#cp-top-${safeId})`}
                        />
                      )}

                      {/* Fine 1px dashed inner stitch */}
                      {stitched && (
                        <Polygon
                          points={notchedPlaquePoints(tilePadX + 5.2, tileTopY + 4.6, Math.max(4, innerW - 10.4), Math.max(4, surfaceH - 9.2), Math.max(2.8, tileCut - 2.6))}
                          fill="none"
                          stroke={active ? PAPER.goldEdge : 'rgba(92, 68, 44, 0.44)'}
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

      {/* Subtle clipped matte paper fiber grain on the top cardstock surface (Web) */}
      {Platform.OS === 'web' && (
        <View
          pointerEvents="none"
          style={
            isRound
              ? [
                  styles.roundTopGrain,
                  {
                    top: 3,
                    left: 6.5,
                    width: Math.max(8, width - 13),
                    height: Math.max(6, surfaceH - 6),
                    borderRadius: Math.max(8, width / 2),
                  },
                ]
              : [
                  styles.tileTopGrain,
                  {
                    top: tileTopY + 2.2,
                    left: tilePadX + 2.6,
                    width: Math.max(8, width - tilePadX * 2 - 5.2),
                    height: Math.max(8, surfaceH - 4.4),
                    clipPath: notchedPlaqueCssClip(Math.max(3.5, tileCut - 1.4)),
                    WebkitClipPath: notchedPlaqueCssClip(Math.max(3.5, tileCut - 1.4)),
                  } as unknown as ViewStyle,
                ]
          }
        >
          <PaperTextureLayer
            tone="cream"
            opacity={isRound ? 0.28 : 0.3}
            blendMode="multiply"
          />
        </View>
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
  roundTopGrain: {
    position: 'absolute',
    overflow: 'hidden',
    zIndex: 2,
  },
  tileTopGrain: {
    position: 'absolute',
    overflow: 'hidden',
    zIndex: 2,
  },
  contentOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'flex-end',
    zIndex: 4,
  },
});

export default CorrugatedPedestal;
