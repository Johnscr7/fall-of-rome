import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { COLORS, FONTS, Pushpin, TypewriterLabel } from './EvidenceKit';

export interface GeoBounds {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
}

export interface GeoCity {
  name: string;
  lon?: number;
  lat?: number;
  x?: number;
  y?: number;
  role?: 'capital' | 'primary' | 'secondary';
  pulse?: boolean;
  pulseColor?: string;
  appearFrame?: number;
  subtitle?: string;
}

export interface GeoBorderLabel {
  text: string;
  lon?: number;
  lat?: number;
  x?: number;
  y?: number;
  startFrame?: number;
  variant?: 'blackPill' | 'redPill';
}

export interface GeoBorder {
  id?: string;
  points?: [number, number][];
  svgPath?: string;
  startFrame: number;
  durationFrames?: number;
  dashed?: boolean;
  color?: string;
  strokeWidth?: number;
  labels?: GeoBorderLabel[];
}

export interface GeoRoute {
  from?: [number, number];
  to?: [number, number];
  via?: [number, number][];
  svgPath?: string;
  style?: 'arrow' | 'footsteps' | 'train' | 'dashed' | 'flight';
  color?: string;
  label?: string;
  startFrame: number;
  durationFrames?: number;
}

export interface GeoZone {
  lon?: number;
  lat?: number;
  x?: number;
  y?: number;
  radius?: number;
  label?: string;
  color?: string;
  startFrame?: number;
}

export interface GeoMapProps {
  x: number;
  y: number;
  width?: number;
  height?: number;
  startFrame: number;
  title?: string;
  theme?: 'sepia' | 'dark' | 'blueprint';
  bounds?: GeoBounds;
  landmasses?: Array<{ points?: [number, number][]; svgPath?: string; fill?: string; stroke?: string }>;
  cities?: GeoCity[];
  borders?: GeoBorder[];
  routes?: GeoRoute[];
  zones?: GeoZone[];
  /** Legacy FallOfRome props for backwards compatibility */
  splitFrame?: number;
  invasionFrame?: number;
}

// Simplified vector coastlines ([lon, lat]) for recognizable world geography out of the box
const WORLD_COASTLINES: Array<[number, number][]> = [
  // North America
  [[-168, 65], [-160, 71], [-140, 70], [-125, 71], [-95, 74], [-80, 70], [-65, 62], [-55, 52], [-66, 44], [-70, 41], [-75, 35], [-81, 31], [-80, 25], [-83, 29], [-90, 29], [-97, 26], [-96, 19], [-88, 21], [-84, 10], [-78, 8], [-85, 11], [-92, 15], [-105, 20], [-110, 24], [-117, 32], [-124, 40], [-125, 49], [-136, 58], [-152, 60], [-165, 60], [-168, 65]],
  // South America
  [[-78, 9], [-72, 12], [-62, 10], [-50, 1], [-35, -6], [-38, -13], [-41, -22], [-48, -28], [-54, -34], [-62, -40], [-68, -52], [-73, -54], [-75, -45], [-71, -30], [-70, -18], [-77, -12], [-81, -5], [-78, 2], [-78, 9]],
  // Europe (mainland)
  [[-9, 37], [-9, 43], [-2, 43], [-5, 48], [2, 51], [8, 54], [9, 57], [12, 56], [14, 54], [20, 55], [24, 60], [21, 65], [16, 69], [28, 71], [42, 67], [60, 69], [60, 52], [45, 44], [38, 45], [29, 46], [28, 41], [24, 38], [22, 37], [19, 40], [16, 38], [13, 41], [9, 44], [5, 43], [3, 42], [-5, 36], [-9, 37]],
  // Italy detail
  [[8, 44], [12, 45], [14, 42], [18, 40], [16, 38], [12, 41], [8, 44]],
  // UK & Ireland
  [[-6, 50], [-5, 55], [-6, 58], [-2, 58], [1, 53], [1, 51], [-6, 50]],
  [[-10, 52], [-9, 55], [-6, 54], [-7, 52], [-10, 52]],
  // Africa
  [[-6, 36], [10, 37], [12, 33], [25, 32], [33, 31], [43, 12], [51, 12], [41, -2], [40, -15], [35, -24], [28, -33], [18, -34], [14, -22], [12, -6], [9, 4], [2, 6], [-8, 5], [-17, 15], [-16, 23], [-9, 32], [-6, 36]],
  // Madagascar
  [[44, -25], [47, -25], [50, -15], [49, -12], [44, -18], [44, -25]],
  // Middle East & Asia
  [[27, 41], [36, 37], [35, 31], [43, 13], [59, 22], [56, 26], [49, 30], [56, 27], [67, 25], [72, 20], [77, 8], [80, 14], [89, 22], [97, 16], [103, 1], [105, 10], [109, 14], [108, 21], [116, 23], [121, 31], [120, 37], [126, 38], [129, 35], [131, 42], [141, 53], [162, 60], [178, 66], [160, 70], [130, 72], [104, 77], [75, 73], [60, 69], [52, 46], [42, 43], [36, 41], [27, 41]],
  // Japan
  [[130, 31], [135, 34], [141, 38], [145, 44], [140, 42], [137, 37], [131, 34], [130, 31]],
  // Indonesia / Borneo / New Guinea
  [[96, 5], [105, -6], [114, -8], [106, -3], [96, 5]],
  [[109, -3], [118, -3], [118, 6], [111, 2], [109, -3]],
  [[132, -2], [141, -3], [150, -10], [140, -8], [132, -2]],
  // Australia & NZ
  [[114, -22], [123, -16], [136, -12], [142, -11], [146, -18], [153, -27], [150, -37], [140, -38], [131, -32], [115, -34], [114, -22]],
  [[167, -46], [174, -41], [178, -37], [173, -35], [167, -46]],
  // Greenland
  [[-52, 60], [-42, 60], [-20, 72], [-25, 82], [-60, 82], [-70, 76], [-52, 60]],
];

const THEMES = {
  sepia: {
    bg: 'linear-gradient(135deg, #c6b384 0%, #8e7b53 60%, #5b4d33 100%)',
    border: COLORS.paper,
    landFill: 'rgba(55,44,28,0.22)',
    landStroke: 'rgba(255,244,214,0.48)',
    grid: 'rgba(40,30,18,0.14)',
    text: '#1b1610',
    subtext: '#2d2318',
    accent: COLORS.crimson,
    routeDefault: COLORS.crimson,
  },
  dark: {
    bg: 'linear-gradient(135deg, #1b222c 0%, #10151c 60%, #090b0f 100%)',
    border: COLORS.paper,
    landFill: 'rgba(184,155,94,0.16)',
    landStroke: 'rgba(234,226,207,0.38)',
    grid: 'rgba(234,226,207,0.08)',
    text: '#eae2cf',
    subtext: '#b89b5e',
    accent: '#ef4444',
    routeDefault: '#ef4444',
  },
  blueprint: {
    bg: 'linear-gradient(135deg, #13314f 0%, #0b1e33 65%, #071322 100%)',
    border: '#dce9f7',
    landFill: 'rgba(130,190,255,0.14)',
    landStroke: 'rgba(190,225,255,0.55)',
    grid: 'rgba(160,210,255,0.15)',
    text: '#eef6ff',
    subtext: '#9bc4ed',
    accent: '#ff5252',
    routeDefault: '#ffd166',
  },
};

function projectPoint(
  lon: number,
  lat: number,
  bounds: GeoBounds,
  width: number,
  height: number,
  pad = 36
): [number, number] {
  const usableW = width - pad * 2;
  const usableH = height - pad * 2;
  const x = pad + ((lon - bounds.minLon) / Math.max(0.001, bounds.maxLon - bounds.minLon)) * usableW;
  const y = pad + ((bounds.maxLat - lat) / Math.max(0.001, bounds.maxLat - bounds.minLat)) * usableH;
  return [x, y];
}

function pointsToSvgPath(pts: [number, number][], close = false): string {
  if (!pts.length) return '';
  const head = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  const rest = pts.slice(1).map(([px, py]) => `L ${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
  return close ? `${head} ${rest} Z` : `${head} ${rest}`;
}

function resolveCoord(
  item: { lon?: number; lat?: number; x?: number; y?: number },
  bounds: GeoBounds | undefined,
  width: number,
  height: number
): [number, number] {
  if (typeof item.x === 'number' && typeof item.y === 'number') {
    return [item.x, item.y];
  }
  if (bounds && typeof item.lon === 'number' && typeof item.lat === 'number') {
    return projectPoint(item.lon, item.lat, bounds, width, height);
  }
  return [width * 0.5, height * 0.5];
}

function buildCurvedRoute(fromPt: [number, number], toPt: [number, number], viaPts?: [number, number][]) {
  if (viaPts && viaPts.length > 0) {
    const all = [fromPt, ...viaPts, toPt];
    return {
      path: pointsToSvgPath(all, false),
      samples: all,
      endTangentDeg: Math.atan2(toPt[1] - all[all.length - 2][1], toPt[0] - all[all.length - 2][0]) * (180 / Math.PI),
    };
  }
  const dx = toPt[0] - fromPt[0];
  const dy = toPt[1] - fromPt[1];
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const curve = Math.min(90, dist * 0.18);
  const cx = (fromPt[0] + toPt[0]) / 2 + nx * curve;
  const cy = (fromPt[1] + toPt[1]) / 2 + ny * curve;
  const samples: [number, number][] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    samples.push([
      mt * mt * fromPt[0] + 2 * mt * t * cx + t * t * toPt[0],
      mt * mt * fromPt[1] + 2 * mt * t * cy + t * t * toPt[1],
    ]);
  }
  const last = samples[samples.length - 1];
  const prev = samples[samples.length - 2];
  return {
    path: `M ${fromPt[0].toFixed(1)} ${fromPt[1].toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${toPt[0].toFixed(1)} ${toPt[1].toFixed(1)}`,
    samples,
    endTangentDeg: Math.atan2(last[1] - prev[1], last[0] - prev[0]) * (180 / Math.PI),
  };
}

export const GeoMap: React.FC<GeoMapProps> = ({
  x,
  y,
  width = 1120,
  height = 660,
  startFrame,
  title,
  theme = 'sepia',
  bounds,
  landmasses,
  cities,
  borders,
  routes,
  zones,
  splitFrame,
  invasionFrame,
}) => {
  const frame = useCurrentFrame();
  const palette = THEMES[theme] ?? THEMES.sepia;
  const isLegacyRoman =
    !bounds && !cities?.length && !routes?.length && !borders?.length && (splitFrame !== undefined || invasionFrame !== undefined);

  const activeBounds: GeoBounds | undefined = React.useMemo(
    () => bounds ?? (isLegacyRoman ? { minLon: -10, maxLon: 34, minLat: 31, maxLat: 54 } : undefined),
    [bounds, isLegacyRoman]
  );

  // Render coastlines that overlap activeBounds
  const visibleCoastlines = React.useMemo(() => {
    if (!activeBounds || isLegacyRoman) return [];
    const padLon = (activeBounds.maxLon - activeBounds.minLon) * 0.6;
    const padLat = (activeBounds.maxLat - activeBounds.minLat) * 0.6;
    return WORLD_COASTLINES.filter((poly) =>
      poly.some(
        ([lon, lat]) =>
          lon >= activeBounds.minLon - padLon &&
          lon <= activeBounds.maxLon + padLon &&
          lat >= activeBounds.minLat - padLat &&
          lat <= activeBounds.maxLat + padLat
      )
    ).map((poly) => pointsToSvgPath(poly.map(([lon, lat]) => projectPoint(lon, lat, activeBounds, width, height)), true));
  }, [activeBounds, isLegacyRoman, width, height]);

  if (frame < startFrame) return null;

  const pulse = ((frame - startFrame) % 45) / 45;

  const legacySplitProgress =
    isLegacyRoman && splitFrame !== undefined
      ? interpolate(frame, [splitFrame, splitFrame + 25], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      : 0;
  const legacyInvProgress =
    isLegacyRoman && invasionFrame !== undefined
      ? interpolate(frame, [invasionFrame, invasionFrame + 45], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      : 0;

  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width,
        height,
        background: palette.bg,
        border: `14px solid ${palette.border}`,
        boxShadow: '0 24px 55px rgba(0,0,0,0.75)',
        overflow: 'hidden',
      }}
    >
      <Pushpin y={10} />
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {/* Cartographic graticule */}
        {[0.2, 0.4, 0.6, 0.8].map((frac) => (
          <React.Fragment key={frac}>
            <line x1={width * frac} y1={0} x2={width * frac} y2={height} stroke={palette.grid} strokeWidth={1} />
            <line x1={0} y1={height * frac} x2={width} y2={height * frac} stroke={palette.grid} strokeWidth={1} />
          </React.Fragment>
        ))}

        {/* Legacy Fall of Rome landmass & animations */}
        {isLegacyRoman ? (
          <>
            <path
              d="M 60 220 Q 180 120 340 150 T 620 130 T 940 160 L 1060 360 Q 860 340 720 430 T 420 460 T 120 420 Z"
              fill={palette.landFill}
              stroke={palette.landStroke}
              strokeWidth={2.5}
            />
            {splitFrame !== undefined && frame >= splitFrame && (
              <line
                x1={560}
                y1={80}
                x2={560}
                y2={80 + 480 * legacySplitProgress}
                stroke={COLORS.crimson}
                strokeWidth={4}
                strokeDasharray="10 8"
              />
            )}
            {invasionFrame !== undefined && frame >= invasionFrame && (
              <>
                <path
                  d="M 320 90 Q 410 210 475 340"
                  fill="none"
                  stroke={COLORS.crimson}
                  strokeWidth={4}
                  strokeDasharray="12 10"
                  strokeDashoffset={350 * (1 - legacyInvProgress)}
                />
                <path
                  d="M 180 110 Q 170 340 310 475 Q 430 430 475 355"
                  fill="none"
                  stroke={COLORS.crimson}
                  strokeWidth={4}
                  strokeDasharray="12 10"
                  strokeDashoffset={620 * (1 - legacyInvProgress)}
                />
              </>
            )}
            <circle cx={480} cy={350} r={12 + pulse * 48} fill="none" stroke={COLORS.crimson} strokeWidth={2} opacity={1 - pulse} />
            <circle cx={480} cy={350} r={8} fill={COLORS.crimson} />
            <text x={496} y={356} fontFamily={FONTS.serif} fontSize={24} fontWeight={800} fill="#1b1610">
              ROME
            </text>
            <circle cx={785} cy={325} r={7} fill="#1b1610" />
            <text x={800} y={331} fontFamily={FONTS.serif} fontSize={20} fontWeight={700} fill="#1b1610">
              CONSTANTINOPLE
            </text>
            <circle cx={320} cy={145} r={6} fill="#1b1610" />
            <text x={210} y={135} fontFamily={FONTS.mono} fontSize={15} fontWeight={700} fill="#2d2318">
              RHINE FRONTIER
            </text>
          </>
        ) : (
          <>
            {/* Built-in projected world coastlines */}
            {visibleCoastlines.map((d, i) => (
              <path key={`coast-${i}`} d={d} fill={palette.landFill} stroke={palette.landStroke} strokeWidth={2} />
            ))}

            {/* Custom landmasses / regions */}
            {landmasses?.map((lm, i) => {
              const d =
                lm.svgPath ??
                (lm.points && activeBounds
                  ? pointsToSvgPath(lm.points.map(([lon, lat]) => projectPoint(lon, lat, activeBounds, width, height)), true)
                  : '');
              if (!d) return null;
              return (
                <path
                  key={`lm-${i}`}
                  d={d}
                  fill={lm.fill ?? palette.landFill}
                  stroke={lm.stroke ?? palette.landStroke}
                  strokeWidth={2.5}
                />
              );
            })}

            {/* Highlight zones */}
            {zones?.map((zone, i) => {
              const zStart = zone.startFrame ?? startFrame;
              if (frame < zStart) return null;
              const [zx, zy] = resolveCoord(zone, activeBounds, width, height);
              const zProg = interpolate(frame, [zStart, zStart + 18], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
              const r = (zone.radius ?? 55) * zProg;
              const zColor = zone.color ?? palette.accent;
              return (
                <g key={`zone-${i}`}>
                  <circle cx={zx} cy={zy} r={r} fill={zColor} fillOpacity={0.14} stroke={zColor} strokeWidth={2} strokeDasharray="6 4" />
                  {zone.label && zProg > 0.5 && (
                    <text x={zx} y={zy - r - 8} textAnchor="middle" fontFamily={FONTS.mono} fontSize={13} fontWeight={700} fill={palette.text}>
                      {zone.label.toUpperCase()}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Animated Borders */}
            {borders?.map((border, i) => {
              if (frame < border.startFrame) return null;
              const dur = border.durationFrames ?? 28;
              const prog = interpolate(frame, [border.startFrame, border.startFrame + dur], [0, 1], {
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp',
              });
              const d =
                border.svgPath ??
                (border.points && activeBounds
                  ? pointsToSvgPath(border.points.map(([lon, lat]) => projectPoint(lon, lat, activeBounds, width, height)))
                  : '');
              const dashLen = 1200;
              return (
                <g key={`border-${i}`}>
                  {d && (
                    <path
                      d={d}
                      fill="none"
                      stroke={border.color ?? palette.accent}
                      strokeWidth={border.strokeWidth ?? 4}
                      strokeDasharray={border.dashed === false ? `${dashLen}` : '12 8'}
                      strokeDashoffset={dashLen * (1 - prog)}
                    />
                  )}
                </g>
              );
            })}

            {/* Animated Routes (arrows / footsteps / train / flight / dashed) */}
            {routes?.map((route, i) => {
              if (frame < route.startFrame) return null;
              const dur = route.durationFrames ?? 40;
              const prog = interpolate(frame, [route.startFrame, route.startFrame + dur], [0, 1], {
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp',
              });
              const rColor = route.color ?? palette.routeDefault;
              const style = route.style ?? 'arrow';

              let d = route.svgPath ?? '';
              let samples: [number, number][] = [];
              let headAngle = 0;
              if (!d && route.from && route.to && activeBounds) {
                const fromPt = projectPoint(route.from[0], route.from[1], activeBounds, width, height);
                const toPt = projectPoint(route.to[0], route.to[1], activeBounds, width, height);
                const viaPts = route.via?.map(([lon, lat]) => projectPoint(lon, lat, activeBounds, width, height));
                const built = buildCurvedRoute(fromPt, toPt, viaPts);
                d = built.path;
                samples = built.samples;
                headAngle = built.endTangentDeg;
              }
              if (!d) return null;

              const sampleIdx = samples.length
                ? Math.min(samples.length - 1, Math.floor(prog * (samples.length - 1)))
                : 0;
              const headPt = samples[sampleIdx];
              const prevPt = samples[Math.max(0, sampleIdx - 1)];
              const liveAngle =
                headPt && prevPt && (headPt[0] !== prevPt[0] || headPt[1] !== prevPt[1])
                  ? Math.atan2(headPt[1] - prevPt[1], headPt[0] - prevPt[0]) * (180 / Math.PI)
                  : headAngle;

              const pathLen = 1200;
              return (
                <g key={`route-${i}`}>
                  {style === 'train' ? (
                    <>
                      <path
                        d={d}
                        fill="none"
                        stroke={rColor}
                        strokeWidth={6}
                        strokeDasharray="3 10"
                        strokeDashoffset={pathLen * (1 - prog)}
                      />
                      <path
                        d={d}
                        fill="none"
                        stroke={rColor}
                        strokeWidth={2}
                        strokeDashoffset={pathLen * (1 - prog)}
                        strokeDasharray={pathLen}
                      />
                      {headPt && (
                        <rect
                          x={headPt[0] - 8}
                          y={headPt[1] - 5}
                          width={16}
                          height={10}
                          rx={2}
                          fill={rColor}
                          transform={`rotate(${liveAngle} ${headPt[0]} ${headPt[1]})`}
                        />
                      )}
                    </>
                  ) : style === 'footsteps' ? (
                    <>
                      {samples.slice(0, sampleIdx + 1).map(([sx, sy], sIdx) => (
                        <circle
                          key={sIdx}
                          cx={sx + (sIdx % 2 === 0 ? -3 : 3)}
                          cy={sy + (sIdx % 2 === 0 ? 3 : -3)}
                          r={3.2}
                          fill={rColor}
                          opacity={0.85}
                        />
                      ))}
                    </>
                  ) : (
                    <>
                      <path
                        d={d}
                        fill="none"
                        stroke={rColor}
                        strokeWidth={style === 'flight' ? 3 : 4}
                        strokeDasharray={style === 'flight' ? '6 6' : '12 8'}
                        strokeDashoffset={pathLen * (1 - prog)}
                      />
                      {style === 'arrow' && headPt && prog > 0.05 && (
                        <polygon
                          points="0,-7 14,0 0,7"
                          fill={rColor}
                          transform={`translate(${headPt[0]} ${headPt[1]}) rotate(${liveAngle})`}
                        />
                      )}
                    </>
                  )}
                  {route.label && samples.length > 0 && prog > 0.45 && (
                    <text
                      x={samples[Math.floor(samples.length / 2)][0]}
                      y={samples[Math.floor(samples.length / 2)][1] - 12}
                      textAnchor="middle"
                      fontFamily={FONTS.mono}
                      fontSize={13}
                      fontWeight={700}
                      fill={palette.text}
                    >
                      {route.label.toUpperCase()}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Cities / Markers with optional Sonar Pulses */}
            {cities?.map((city, i) => {
              const cStart = city.appearFrame ?? startFrame;
              if (frame < cStart) return null;
              const [cx, cy] = resolveCoord(city, activeBounds, width, height);
              const isCapital = city.role === 'capital';
              const isPrimary = city.role === 'primary';
              const dotR = isCapital ? 8 : isPrimary ? 6.5 : 5;
              const pColor = city.pulseColor ?? palette.accent;
              return (
                <g key={`city-${i}`}>
                  {(city.pulse || isCapital) && (
                    <circle cx={cx} cy={cy} r={10 + pulse * 42} fill="none" stroke={pColor} strokeWidth={2} opacity={1 - pulse} />
                  )}
                  <circle cx={cx} cy={cy} r={dotR} fill={isCapital || city.pulse ? pColor : palette.text} />
                  <text
                    x={cx + dotR + 8}
                    y={cy + 5}
                    fontFamily={isCapital || isPrimary ? FONTS.serif : FONTS.mono}
                    fontSize={isCapital ? 22 : isPrimary ? 18 : 14}
                    fontWeight={800}
                    fill={palette.text}
                  >
                    {city.name.toUpperCase()}
                  </text>
                  {city.subtitle && (
                    <text x={cx + dotR + 8} y={cy + 22} fontFamily={FONTS.mono} fontSize={12} fontWeight={700} fill={palette.subtext}>
                      {city.subtitle.toUpperCase()}
                    </text>
                  )}
                </g>
              );
            })}
          </>
        )}

        {/* Compass rose */}
        <g transform={`translate(${width - 54}, ${height - 54})`} opacity={0.45}>
          <circle cx={0} cy={0} r={22} fill="none" stroke={palette.text} strokeWidth={1.5} />
          <polygon points="0,-18 5,0 0,-4 -5,0" fill={palette.accent} />
          <polygon points="0,18 5,0 0,4 -5,0" fill={palette.text} />
          <text x={0} y={-25} textAnchor="middle" fontFamily={FONTS.mono} fontSize={11} fontWeight={700} fill={palette.text}>
            N
          </text>
        </g>
      </svg>

      {/* Map header badge */}
      {title && (
        <TypewriterLabel
          text={title}
          startFrame={startFrame + 4}
          variant="blackPill"
          fontSize={16}
          style={{ position: 'absolute', left: 20, top: 20 }}
        />
      )}

      {/* Border pill labels (supports both generic borders and legacy FallOfRome) */}
      {isLegacyRoman && splitFrame !== undefined && frame >= splitFrame && (
        <>
          <TypewriterLabel
            text="WESTERN EMPIRE"
            startFrame={splitFrame + 10}
            variant="blackPill"
            fontSize={16}
            style={{ position: 'absolute', left: 210, top: 440 }}
          />
          <TypewriterLabel
            text="EASTERN EMPIRE"
            startFrame={splitFrame + 18}
            variant="blackPill"
            fontSize={16}
            style={{ position: 'absolute', left: 690, top: 440 }}
          />
        </>
      )}

      {!isLegacyRoman &&
        borders?.map((border, bIdx) =>
          border.labels?.map((lbl, lIdx) => {
            const [lx, ly] = resolveCoord(lbl, activeBounds, width, height);
            return (
              <TypewriterLabel
                key={`blbl-${bIdx}-${lIdx}`}
                text={lbl.text}
                startFrame={lbl.startFrame ?? border.startFrame + 10}
                variant={lbl.variant ?? 'blackPill'}
                fontSize={15}
                style={{ position: 'absolute', left: lx, top: ly }}
              />
            );
          })
        )}
    </div>
  );
};

export const FlipCalendar: React.FC<{
  x: number;
  y: number;
  startFrame: number;
  fromYear?: number;
  toYear?: number;
  headerLabel?: string;
}> = ({ x, y, startFrame, fromYear = 410, toYear = 476, headerLabel = 'AD TIMELINE' }) => {
  const frame = useCurrentFrame();
  if (frame < startFrame) return null;
  const progress = interpolate(frame, [startFrame, startFrame + 35], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const year = Math.round(fromYear + (toYear - fromYear) * progress);
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: 170, background: COLORS.paper, boxShadow: '0 14px 32px rgba(0,0,0,0.7)', textAlign: 'center' }}>
      <div style={{ background: COLORS.crimson, color: '#fff', fontFamily: FONTS.mono, fontWeight: 700, fontSize: 16, padding: '6px 8px', letterSpacing: '0.1em' }}>
        {headerLabel}
      </div>
      <div style={{ fontFamily: FONTS.serif, fontSize: 54, fontWeight: 900, color: COLORS.ink, padding: '16px 0' }}>{year}</div>
    </div>
  );
};
