import React, { useMemo } from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import countries50m from 'world-atlas/countries-50m.json';
import { FONTS } from './EvidenceKit';

export interface EmpireMapProps {
  startFrame: number;
  endFrame: number;
  center: [number, number];
  scale?: number;
  yearLabel: string;
  empireTitle?: string;
  statBadge?: string;
  highlights?: { match: string; color: string }[];
  cities?: { name: string; lon: number; lat: number }[];
  arrows?: { from: [number, number]; to: [number, number]; color?: string }[];
}

export const EmpireMapScene: React.FC<{ scene: EmpireMapProps }> = ({ scene }) => {
  const frame = useCurrentFrame();
const { landPaths, projCities, projArrows } = useMemo(() => {
    const proj = geoNaturalEarth1().center(scene.center).scale(scene.scale || 1050).translate([960, 540]);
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
      const hit = (scene.highlights || []).find((h) => cName.includes(h.match.toLowerCase()));
      lands.push({ d, fill: hit ? hit.color : '#383e47', lit: Boolean(hit) });
    }

    const pCities = (scene.cities || []).map((c) => {
      const pt = proj([c.lon, c.lat]) || [0, 0];
      return { ...c, px: pt[0], py: pt[1] };
    });

    const pArrows = (scene.arrows || []).map((a) => {
      const p1 = proj(a.from) || [0, 0];
      const p2 = proj(a.to) || [0, 0];
      const mx = (p1[0] + p2[0]) / 2;
      const my = (p1[1] + p2[1]) / 2 - Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 0.25;
      return { d: `M ${p1[0]} ${p1[1]} Q ${mx} ${my} ${p2[0]} ${p2[1]}`, len: Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 1.4, color: a.color || '#f5c542' };
    });

    return { landPaths: lands, projCities: pCities, projArrows: pArrows };
  }, [scene.center, scene.scale, scene.highlights, scene.cities, scene.arrows]);
  if (frame < scene.startFrame || frame >= scene.endFrame) return null;

  const local = frame - scene.startFrame;
  const dur = Math.max(1, scene.endFrame - scene.startFrame);
  const fade = Math.min(
    interpolate(local, [0, 8], [0, 1], { extrapolateRight: 'clamp' }),
    interpolate(scene.endFrame - frame, [0, 8], [0, 1], { extrapolateRight: 'clamp' })
  );
  const zoom = interpolate(local, [0, dur], [1.0, 1.08], { extrapolateRight: 'clamp' });

  // Label-pill collision avoidance: city pills are drawn to the right of
  // their pin; when two pills would overlap (BERLIN/TORGAU, SEELOW/BERLIN),
  // stagger the later one downward by one pill height + 4px until it clears.
  // Pins stay put — only the pill moves.
  const labelDy = (() => {
    const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
    return projCities.map((c) => {
      const w = c.name.length * 12 + 20;
      let dy = 0;
      for (let guard = 0; guard < 6; guard++) {
        const rect = { x: c.px + 12, y: c.py - 16 + dy, w, h: 28 };
        const hit = placed.some(
          (p) => rect.x < p.x + p.w && p.x < rect.x + rect.w && rect.y < p.y + p.h && p.y < rect.y + rect.h
        );
        if (!hit) {
          placed.push(rect);
          return dy;
        }
        dy += 32;
      }
      placed.push({ x: c.px + 12, y: c.py - 16 + dy, w, h: 28 });
      return dy;
    });
  })();

  

  return (
    <AbsoluteFill style={{ background: '#12161d', opacity: fade, zIndex: 42 }}>
      <svg width="100%" height="100%" viewBox="0 0 1920 1080" style={{ transform: `scale(${zoom})` }}>
        <g style={{ filter: 'drop-shadow(0px 6px 10px rgba(0,0,0,0.65))' }}>
          {landPaths.map((l, i) => (
            <path key={i} d={l.d} fill={l.fill} stroke={l.lit ? '#f7f2e7' : '#232830'} strokeWidth={l.lit ? 1.8 : 0.9} />
          ))}
        </g>

        {projArrows.map((ar, i) => {
          const prog = interpolate(local, [12 + i * 14, 48 + i * 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          if (prog <= 0.02) return null;
          return (
            <path key={i} d={ar.d} fill="none" stroke={ar.color} strokeWidth={7} strokeDasharray={ar.len} strokeDashoffset={ar.len * (1 - prog)} strokeLinecap="round" />
          );
        })}

        {projCities.map((c, i) => (
          <g key={i}>
            <circle cx={c.px} cy={c.py} r={8} fill="#f5c542" stroke="#14110e" strokeWidth={2.5} />
            <rect x={c.px + 12} y={c.py - 16 + labelDy[i]} width={c.name.length * 12 + 20} height={28} rx={4} fill="rgba(18,22,29,0.88)" />
            <text x={c.px + 22} y={c.py + 4 + labelDy[i]} fontFamily={FONTS.mono} fontSize={16} fontWeight={700} fill="#f7f2e7">{c.name.toUpperCase()}</text>
          </g>
        ))}
      </svg>

      {scene.empireTitle && (
        <div style={{ position: 'absolute', top: 56, left: 64, fontFamily: FONTS.serif, fontSize: 44, fontWeight: 900, color: '#f7f2e7', textShadow: '0 4px 16px rgba(0,0,0,0.9)' }}>
          {scene.empireTitle}
        </div>
      )}
      {scene.statBadge && (
        <div style={{ position: 'absolute', top: 120, left: 64, background: '#14110e', border: '2px solid #f5c542', color: '#f5c542', fontFamily: FONTS.mono, fontWeight: 700, fontSize: 22, padding: '6px 16px', borderRadius: 6 }}>
          {scene.statBadge}
        </div>
      )}
      <div style={{ position: 'absolute', bottom: 130, left: '50%', transform: 'translateX(-50%)', background: '#14110e', border: '2px solid rgba(247,242,231,0.3)', color: '#f5c542', fontFamily: FONTS.serif, fontWeight: 900, fontSize: 34, padding: '8px 28px', borderRadius: 12, boxShadow: '0 10px 30px rgba(0,0,0,0.75)' }}>
        {scene.yearLabel}
      </div>
    </AbsoluteFill>
  );
};
