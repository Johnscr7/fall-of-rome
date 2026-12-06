import React, { useMemo } from 'react';
import { interpolate, staticFile, useCurrentFrame } from 'remotion';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import countries50m from 'world-atlas/countries-50m.json';
import { FONTS } from './EvidenceKit';

export interface FlatMapCity {
  name: string;
  lon: number;
  lat: number;
  appearFrame?: number;
}

export interface FlatMapRoute {
  from: [number, number];
  to: [number, number];
  color?: string;
  startFrame?: number;
  durationFrames?: number;
}

export interface FlatMapHighlight {
  match: string;
  color: string;
}

/**
 * Flat dark map card — the EmpireMapScene look (dark slate land, highlighted
 * country in red, gold city pins) sized to a board card. Replaces the
 * 3D globe board items, which the user found repetitive.
 */
export const FlatMapCard: React.FC<{
  width: number;
  height: number;
  center?: [number, number];
  scale?: number;
  cities?: FlatMapCity[];
  routes?: FlatMapRoute[];
  highlights?: FlatMapHighlight[];
  startFrame?: number;
  /** When set, the card shows this image instead of the rendered digital map
   * (used for the hand-drawn parchment map cards). */
  image?: string;
  /** Optional gold evidence callout pill, bottom-left of the card. */
  callout?: string;
}> = ({
  width,
  height,
  center = [13.4, 52.52],
  scale = 420,
  cities = [],
  routes = [],
  highlights = [{ match: 'Germany', color: '#c62828' }],
  startFrame = 0,
  image,
  callout,
}) => {
  const frame = useCurrentFrame();

  const { landPaths, projCities, projRoutes } = useMemo(() => {
    const proj = geoNaturalEarth1().center(center).scale(scale).translate([width / 2, height / 2]);
    const pathGen = geoPath(proj);
    const topo = countries50m as unknown as Parameters<typeof feature>[0] & {
      objects: { countries: Parameters<typeof feature>[1] };
    };
    const countries = feature(topo, topo.objects.countries) as unknown as {
      features: Array<GeoJSON.Feature & { properties?: { name?: string } }>;
    };

    const lands: Array<{ d: string; fill: string; lit: boolean }> = [];
    for (const f of countries.features) {
      const d = pathGen(f);
      if (!d) continue;
      const cName = String(f.properties?.name || '').toLowerCase();
      const hit = (highlights || []).find((h) => cName.includes(h.match.toLowerCase()));
      lands.push({ d, fill: hit ? hit.color : '#383e47', lit: Boolean(hit) });
    }

    const pCities = cities.map((c) => {
      const pt = proj([c.lon, c.lat]) || [0, 0];
      return { ...c, px: pt[0], py: pt[1] };
    });

    const pRoutes = routes.map((r) => {
      const p1 = proj(r.from) || [0, 0];
      const p2 = proj(r.to) || [0, 0];
      const mx = (p1[0] + p2[0]) / 2;
      const my = (p1[1] + p2[1]) / 2 - Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 0.25;
      return {
        d: `M ${p1[0]} ${p1[1]} Q ${mx} ${my} ${p2[0]} ${p2[1]}`,
        len: Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 1.4,
        color: r.color || '#f5c542',
        startFrame: r.startFrame ?? startFrame,
        durationFrames: r.durationFrames ?? 35,
      };
    });

    return { landPaths: lands, projCities: pCities, projRoutes: pRoutes };
  }, [center, scale, width, height, cities, routes, highlights, startFrame]);

  if (frame < startFrame) return null;

  const calloutPill = callout ? (
    <div
      style={{
        position: 'absolute', left: 16, bottom: 16, zIndex: 2,
        background: 'rgba(18,22,29,0.92)', border: '1.5px solid #f5c542',
        color: '#f5c542', fontFamily: FONTS.mono, fontWeight: 700, fontSize: 15,
        padding: '6px 12px', borderRadius: 4, letterSpacing: '0.04em',
      }}
    >
      {callout}
    </div>
  ) : null;

  if (image) {
    return (
      <div style={{ position: 'relative', width, height }}>
        <img src={staticFile(image)} alt="" style={{ width, height, objectFit: 'cover', display: 'block' }} />
        {calloutPill}
      </div>
    );
  }

  return (
    <div style={{ position: 'relative', width, height }}>
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <rect width={width} height={height} fill="#12161d" />
      <g style={{ filter: 'drop-shadow(0px 6px 10px rgba(0,0,0,0.65))' }}>
        {landPaths.map((l, i) => (
          <path key={i} d={l.d} fill={l.fill} stroke={l.lit ? '#f7f2e7' : '#232830'} strokeWidth={l.lit ? 1.8 : 0.9} />
        ))}
      </g>

      {projRoutes.map((rt, i) => {
        const prog = interpolate(frame, [rt.startFrame + 12 + i * 14, rt.startFrame + 48 + i * 14], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        if (prog <= 0.02) return null;
        return (
          <path
            key={i}
            d={rt.d}
            fill="none"
            stroke={rt.color}
            strokeWidth={7}
            strokeDasharray={rt.len}
            strokeDashoffset={rt.len * (1 - prog)}
            strokeLinecap="round"
          />
        );
      })}

      {projCities.map((c, i) => {
        const cStart = c.appearFrame ?? startFrame + i * 10;
        if (frame < cStart) return null;
        // If another city's pin sits just to the right, anchor this label to
        // the left of its pin so the two label pills never cover each other
        // (BERLIN and GERMANY pins are only ~25px apart on the card).
        const crowdedRight = projCities.some(
          (o, j) => j !== i && o.px > c.px && o.px - c.px < 150 && Math.abs(o.py - c.py) < 40
        );
        const labelW = c.name.length * 12 + 20;
        const rectX = crowdedRight ? c.px - 12 - labelW : c.px + 12;
        const textX = crowdedRight ? c.px - 22 : c.px + 22;
        return (
          <g key={i}>
            <circle cx={c.px} cy={c.py} r={8} fill="#f5c542" stroke="#14110e" strokeWidth={2.5} />
            <rect
              x={rectX}
              y={c.py - 16}
              width={labelW}
              height={28}
              rx={4}
              fill="rgba(18,22,29,0.88)"
            />
            <text
              x={textX}
              y={c.py + 4}
              textAnchor={crowdedRight ? 'end' : 'start'}
              fontFamily={FONTS.mono}
              fontSize={16}
              fontWeight={700}
              fill="#f7f2e7"
            >
              {c.name.toUpperCase()}
            </text>
          </g>
        );
      })}
    </svg>
    {calloutPill}
    </div>
  );
};
