import React, { useMemo } from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { geoGraticule10, geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import countries110m from 'world-atlas/countries-110m.json';
import rough from 'roughjs';
import { COLORS, FONTS, Pushpin } from './EvidenceKit';

export interface GeoCity {
  name: string;
  lon: number;
  lat: number;
  appearFrame?: number;
}

export interface GeoRoute {
  from: [number, number];
  to: [number, number];
  color?: string;
  startFrame?: number;
  durationFrames?: number;
}

export const RealGeoMap: React.FC<{
  x: number;
  y: number;
  width?: number;
  height?: number;
  title?: string;
  center?: [number, number];
  scale?: number;
  cities?: GeoCity[];
  routes?: GeoRoute[];
  startFrame?: number;
}> = ({
  x,
  y,
  width = 1120,
  height = 640,
  title = 'ARCHIVAL GEO-MAP',
  center = [16, 41],
  scale = 980,
  cities = [],
  routes = [],
  startFrame = 0,
}) => {
  const frame = useCurrentFrame();
  const local = frame - startFrame;
  const pulse = (Math.max(0, local) % 45) / 45;

  const { landPaths, gratPaths, projectedCities, projectedRoutes } = useMemo(() => {
    const proj = geoNaturalEarth1().center(center).scale(scale).translate([width / 2, height / 2]);
    const pathGen = geoPath(proj);
    const gen = rough.generator({ options: { seed: 42, roughness: 1.25, bowing: 1.1 } });

    const topo = countries110m as unknown as Parameters<typeof feature>[0] & {
      objects: { countries: Parameters<typeof feature>[1] };
    };
    const countries = feature(topo, topo.objects.countries) as unknown as {
      features: Array<GeoJSON.Feature>;
    };

    const land: Array<{ d: string; stroke: string; strokeWidth: number; fill: string }> = [];
    for (const f of countries.features) {
      const d = pathGen(f);
      if (d) land.push({ d, stroke: 'rgba(44,34,25,0.65)', strokeWidth: 1.3, fill: '#b8a274' });
    }

    const gratD = pathGen(geoGraticule10()) || '';
    const grat = gen.toPaths(gen.path(gratD, { stroke: 'rgba(44,34,25,0.18)', strokeWidth: 0.9, roughness: 0.7 }));

    const pCities = cities.map((c) => {
      const pt = proj([c.lon, c.lat]) || [0, 0];
      return { ...c, px: pt[0], py: pt[1] };
    });

    const pRoutes = routes.map((r) => {
      const a = proj(r.from) || [0, 0];
      const b = proj(r.to) || [0, 0];
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2 - Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.22;
      const d = `M ${a[0]} ${a[1]} Q ${mx} ${my} ${b[0]} ${b[1]}`;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.4;
      return { ...r, d, len };
    });

    return { landPaths: land, gratPaths: grat, projectedCities: pCities, projectedRoutes: pRoutes };
  }, [center, scale, width, height, cities, routes]);

  if (frame < startFrame) return null;

  return (
    <div style={{ position: 'absolute', left: x, top: y, width, height, background: 'radial-gradient(circle at 50% 45%, #d6c59a 0%, #99855a 72%, #685838 100%)', border: `14px solid ${COLORS.paper}`, boxShadow: '0 26px 60px rgba(0,0,0,0.78)', overflow: 'hidden' }}>
      <Pushpin y={10} />
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {gratPaths.map((p, idx) => (
          <path key={`g-${idx}`} d={p.d} fill="none" stroke={p.stroke} strokeWidth={p.strokeWidth} />
        ))}
        {landPaths.map((p, idx) => (
          <path key={`l-${idx}`} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.strokeWidth} />
        ))}
        {projectedRoutes.map((rt, idx) => {
          const sFrame = rt.startFrame ?? startFrame + 18 + idx * 16;
          const dur = rt.durationFrames ?? 35;
          const prog = interpolate(frame, [sFrame, sFrame + dur], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          if (frame < sFrame) return null;
          return <path key={`r-${idx}`} d={rt.d} fill="none" stroke={rt.color || COLORS.crimson} strokeWidth={4} strokeDasharray={rt.len} strokeDashoffset={rt.len * (1 - prog)} strokeLinecap="round" />;
        })}
        {projectedCities.map((c, idx) => {
          const cStart = c.appearFrame ?? startFrame + idx * 10;
          if (frame < cStart) return null;
          return (
            <g key={c.name}>
              <circle cx={c.px} cy={c.py} r={8 + pulse * 36} fill="none" stroke={COLORS.crimson} strokeWidth={2} opacity={1 - pulse} />
              <circle cx={c.px} cy={c.py} r={6} fill={COLORS.crimson} stroke="#1a1613" strokeWidth={1.5} />
              <text x={c.px + 11} y={c.py + 5} fontFamily={FONTS.serif} fontSize={19} fontWeight={800} fill="#1a1613">{c.name.toUpperCase()}</text>
            </g>
          );
        })}
      </svg>
      <div style={{ position: 'absolute', top: 18, left: 22, background: '#14110e', color: COLORS.paper, fontFamily: FONTS.mono, fontWeight: 700, fontSize: 15, padding: '6px 14px', letterSpacing: '0.1em' }}>
        {title}
      </div>
    </div>
  );
};
