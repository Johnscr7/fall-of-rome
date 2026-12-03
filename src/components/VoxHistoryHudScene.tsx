import React, { useMemo } from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { geoGraticule10, geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import countries110m from 'world-atlas/countries-110m.json';

const HIST = {
  parchment: '#e6d7b8',
  parchmentDark: '#cbb78d',
  sea: '#9ea8a4',
  seaDark: '#262926',
  ink: '#1f1812',
  crimson: '#8b1e1e',
  gold: '#c89b3c',
  cream: '#f4ead2',
  fontSerif: '"Playfair Display", Georgia, serif',
  fontMono: '"Courier Prime", "Courier New", monospace',
};

export interface VoxHistoryHudProps {
  type: 'mapHud' | 'paintingChart' | 'empireCollage' | 'legacyEmbers';
  startFrame: number;
  endFrame: number;
  title: string;
  subtitle?: string;
  image?: string;
  images?: string[];
  center?: [number, number];
  scale?: number;
  highlights?: { match: string; color?: string }[];
  arrows?: { from: [number, number]; to: [number, number]; label?: string }[];
  statTitle?: string;
  statBig?: string;
  bars?: { label: string; value: number; color?: string }[];
  timeline?: { year: string; label: string }[];
  bullets?: string[];
  bannerText?: string;
}

export const VoxHistoryHudScene: React.FC<{ scene: VoxHistoryHudProps }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [imgErr, setImgErr] = React.useState(false);

  const mapMemo = useMemo(() => {
    const proj = geoNaturalEarth1().center(scene.center || [14, 42]).scale(scene.scale || 1080).translate([960, 520]);
    const pathGen = geoPath(proj);
    const topo = countries110m as unknown as Parameters<typeof feature>[0] & { objects: { countries: Parameters<typeof feature>[1] } };
    const countries = feature(topo, topo.objects.countries) as unknown as { features: Array<GeoJSON.Feature & { properties?: { name?: string } }> };
    const lands = countries.features.map((f) => {
      const d = pathGen(f);
      if (!d) return null;
      const name = String(f.properties?.name || '').toLowerCase();
      const hit = (scene.highlights || []).find((h) => name.includes(h.match.toLowerCase()));
      return { d, fill: hit ? (hit.color || '#a64d32') : HIST.parchmentDark, lit: Boolean(hit) };
    }).filter(Boolean) as Array<{ d: string; fill: string; lit: boolean }>;
    const gratD = pathGen(geoGraticule10()) || '';
    const arrows = (scene.arrows || []).map((a) => {
      const p1 = proj(a.from) || [0, 0], p2 = proj(a.to) || [0, 0];
      const mx = (p1[0] + p2[0]) / 2, my = (p1[1] + p2[1]) / 2 - Math.hypot(p2[0] - p1[0], b2(p2[1], p1[1])) * 0.22;
      return { d: `M ${p1[0]} ${p1[1]} Q ${mx} ${my} ${p2[0]} ${p2[1]}`, len: Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 1.45, x: p1[0], y: p1[1], label: a.label };
    });
    return { lands, gratD, arrows };
  }, [scene.center, scene.scale, scene.highlights, scene.arrows]);

  if (frame < scene.startFrame || frame >= scene.endFrame) return null;
  const local = frame - scene.startFrame;
  const dur = Math.max(1, scene.endFrame - scene.startFrame);
  const fade = Math.min(interpolate(local, [0, 6], [0, 1], { extrapolateRight: 'clamp' }), interpolate(scene.endFrame - frame, [0, 6], [0, 1], { extrapolateRight: 'clamp' }));
  const pop = spring({ frame: local, fps, config: { damping: 15, stiffness: 150 } });
  const push = interpolate(local, [0, dur], [1.0, 1.07], { extrapolateRight: 'clamp' });

  if (scene.type === 'mapHud') {
    const bars = scene.bars || [{ label: '117', value: 92, color: HIST.gold }, { label: '284', value: 64, color: '#6b5335' }, { label: '395', value: 45, color: '#4a3a26' }, { label: '476', value: 18, color: HIST.crimson }];
    return (
      <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 45%, #d6c49d 0%, #9b8861 100%)', opacity: fade, zIndex: 42 }}>
        <svg width="100%" height="100%" viewBox="0 0 1920 1080" style={{ transform: `scale(${push})` }}>
          <path d={mapMemo.gratD} fill="none" stroke="rgba(31,24,18,0.18)" strokeWidth={1} />
          {mapMemo.lands.map((l, i) => <path key={i} d={l.d} fill={l.fill} stroke={l.lit ? HIST.crimson : 'rgba(31,24,18,0.55)'} strokeWidth={l.lit ? 2.2 : 1.1} />)}
          {mapMemo.arrows.map((ar, i) => {
            const p = interpolate(local, [8 + i * 12, 36 + i * 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
            return (
              <g key={i}>
                <path d={ar.d} fill="none" stroke={HIST.crimson} strokeWidth={7} strokeDasharray="14 8" strokeDashoffset={ar.len * (1 - p)} strokeLinecap="round" />
                <circle cx={ar.x} cy={ar.y} r={9} fill={HIST.crimson} stroke={HIST.cream} strokeWidth={2} />
                {ar.label && p > 0.25 && (
                  <g transform={`translate(${ar.x + 14}, ${ar.y - 34})`}>
                    <rect width={ar.label.length * 13 + 26} height={36} fill={HIST.crimson} stroke={HIST.gold} strokeWidth={2} />
                    <text x={13} y={24} fontFamily={HIST.fontSerif} fontSize={19} fontWeight={800} fill={HIST.cream}>{ar.label}</text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
        {scene.image && !imgErr && (
          <div style={{ position: 'absolute', left: 56, top: '50%', transform: `translateY(-50%) scale(${interpolate(pop, [0, 1], [0.9, 1])})`, width: 390, height: 500, border: `10px solid ${HIST.cream}`, outline: `3px solid ${HIST.ink}`, boxShadow: '0 24px 60px rgba(0,0,0,0.65)', overflow: 'hidden', background: '#1e1712' }}>
            <Img src={staticFile(scene.image)} maxRetries={0} onError={() => setImgErr(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'sepia(35%) contrast(110%)' }} />
          </div>
        )}
        <div style={{ position: 'absolute', top: 64, right: 64, width: 370, background: HIST.parchment, border: `3px solid ${HIST.ink}`, boxShadow: '0 18px 45px rgba(0,0,0,0.45)', padding: '20px 24px' }}>
          <div style={{ fontFamily: HIST.fontMono, fontSize: 15, fontWeight: 700, color: HIST.crimson, letterSpacing: '0.1em' }}>{scene.statTitle || scene.title}</div>
          <div style={{ fontFamily: HIST.fontSerif, fontSize: 52, fontWeight: 900, color: HIST.ink, margin: '4px 0 14px', borderBottom: `2px solid ${HIST.ink}`, paddingBottom: 6 }}>{scene.statBig || '476 AD'}</div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, height: 105, borderBottom: `2px solid ${HIST.ink}`, paddingBottom: 8 }}>
            {bars.map((b, i) => {
              const bh = interpolate(local, [10 + i * 5, 28 + i * 5], [0, Math.min(100, b.value)], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
              return <div key={i} style={{ flex: 1, height: `${bh}%`, background: b.color || HIST.crimson, border: `1.5px solid ${HIST.ink}` }} />;
            })}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  if (scene.type === 'paintingChart') {
    const bars = scene.bars || [{ label: '117 AD', value: 92, color: '#6b4c28' }, { label: '235 AD', value: 65, color: '#8f6b39' }, { label: '395 AD', value: 48, color: '#5c3c24' }, { label: '476 AD', value: 18, color: HIST.crimson }];
    const lineProg = interpolate(local, [10, 38], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return (
      <AbsoluteFill style={{ background: HIST.parchment, opacity: fade, zIndex: 42, flexDirection: 'row' }}>
        <div style={{ flex: 1.05, position: 'relative', overflow: 'hidden', background: '#1a1612', clipPath: 'polygon(0 0, 100% 0, 90% 100%, 0 100%)' }}>
          {scene.image && !imgErr && <Img src={staticFile(scene.image)} maxRetries={0} onError={() => setImgErr(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'sepia(25%) contrast(112%)', transform: `scale(${push})` }} />}
        </div>
        <div style={{ flex: 1, padding: '72px 72px 96px 40px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', backgroundImage: 'linear-gradient(rgba(31,24,18,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(31,24,18,0.08) 1px, transparent 1px)', backgroundSize: '48px 48px' }}>
          <div>
            <div style={{ display: 'inline-block', background: HIST.crimson, border: `2px solid ${HIST.gold}`, color: HIST.cream, fontFamily: HIST.fontSerif, fontSize: 54, fontWeight: 900, lineHeight: 1.02, padding: '10px 22px', textTransform: 'uppercase' }}>{scene.title}</div>
            {scene.subtitle && <div style={{ fontFamily: HIST.fontMono, fontSize: 21, fontWeight: 700, color: HIST.ink, marginTop: 12 }}>{scene.subtitle}</div>}
          </div>
          <svg width="760" height="200" viewBox="0 0 760 200">
            <polyline fill="none" stroke={HIST.crimson} strokeWidth={5} strokeDasharray={900} strokeDashoffset={900 * (1 - lineProg)} points="40,36 240,70 460,120 690,175" />
            <circle cx={690 * lineProg} cy={36 + 139 * lineProg} r={9} fill={HIST.ink} stroke={HIST.gold} strokeWidth={3} />
          </svg>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 28, height: 220, borderBottom: `3px solid ${HIST.ink}`, paddingBottom: 12 }}>
            {bars.map((b, i) => {
              const bh = interpolate(local, [8 + i * 6, 30 + i * 6], [0, Math.min(100, b.value)], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
              return (
                <div key={i} style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }}>
                  <div style={{ fontFamily: HIST.fontSerif, fontSize: 22, fontWeight: 800, color: HIST.ink, marginBottom: 6 }}>{b.label}</div>
                  <div style={{ width: '78%', height: `${bh}%`, background: b.color || HIST.crimson, border: `2px solid ${HIST.ink}` }} />
                </div>
              );
            })}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  if (scene.type === 'empireCollage') {
    const timeline = scene.timeline || [{ year: '117 AD', label: 'PEAK' }, { year: '284 AD', label: 'SPLIT' }, { year: '410 AD', label: 'SACKED' }, { year: '476 AD', label: 'FALL' }];
    const imgs = (scene.images && scene.images.length ? scene.images : scene.image ? [scene.image] : []).slice(0, 3);
    return (
      <AbsoluteFill style={{ background: '#ccb991', opacity: fade, zIndex: 42 }}>
        <svg width="100%" height="100%" viewBox="0 0 1920 1080" style={{ transform: `scale(${push})` }}>
          <path d={mapMemo.gratD} fill="none" stroke="rgba(31,24,18,0.16)" strokeWidth={1} />
          {mapMemo.lands.map((l, i) => <path key={i} d={l.d} fill={l.lit ? '#9e3326' : '#e5d6b5'} stroke="#4a3925" strokeWidth={l.lit ? 2 : 1.1} />)}
          {mapMemo.arrows.map((ar, i) => {
            const p = interpolate(local, [8 + i * 10, 36 + i * 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
            return <path key={i} d={ar.d} fill="none" stroke={HIST.crimson} strokeWidth={7} strokeDasharray="14 8" strokeDashoffset={ar.len * (1 - p)} strokeLinecap="round" />;
          })}
        </svg>
        <div style={{ position: 'absolute', left: 520, top: 360, maxWidth: 520, background: HIST.crimson, border: `3px solid ${HIST.gold}`, padding: '14px 26px', fontFamily: HIST.fontSerif, fontSize: 52, fontWeight: 900, color: HIST.cream, lineHeight: 1.05, boxShadow: '0 16px 40px rgba(0,0,0,0.6)' }}>
          {scene.title}
        </div>
        {imgs.map((im, i) => (
          <div key={i} style={{ position: 'absolute', right: 70 + (i % 2) * 260, top: 150 + i * 165, width: 340, height: 220, border: `8px solid ${HIST.cream}`, outline: `2px solid ${HIST.ink}`, boxShadow: '0 20px 45px rgba(0,0,0,0.65)', overflow: 'hidden', transform: `scale(${interpolate(pop, [0, 1], [0.85, 1])})` }}>
            <Img src={staticFile(im)} maxRetries={0} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'sepia(55%) contrast(115%)' }} />
          </div>
        ))}
        <div style={{ position: 'absolute', left: 90, right: 90, bottom: 96, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: `3px solid ${HIST.ink}`, background: 'rgba(230,215,184,0.9)', padding: '12px 28px' }}>
          {timeline.map((t, i) => (
            <div key={i} style={{ textAlign: 'center' }}>
              <div style={{ fontFamily: HIST.fontSerif, fontSize: 32, fontWeight: 900, color: HIST.crimson }}>{t.year}</div>
              <div style={{ fontFamily: HIST.fontMono, fontSize: 16, fontWeight: 700, color: HIST.ink }}>({t.label})</div>
            </div>
          ))}
        </div>
      </AbsoluteFill>
    );
  }

  const bullets = scene.bullets || ['ENDLESS CIVIL WARS', 'CURRENCY COLLAPSE', 'DIVIDED BORDERS'];
  return (
    <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 45%, #2a1812 0%, #0d0908 85%)', opacity: fade, zIndex: 42, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ position: 'relative', width: 1720, height: 760, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 70px' }}>
        <div style={{ width: 430, fontFamily: HIST.fontSerif, fontSize: 72, fontWeight: 900, color: HIST.cream, lineHeight: 1.0, textTransform: 'uppercase' }}>{scene.title}</div>
        <div style={{ width: 470, height: 590, border: `10px solid ${HIST.cream}`, outline: `3px solid ${HIST.gold}`, boxShadow: '0 28px 80px rgba(0,0,0,0.9)', overflow: 'hidden', transform: `scale(${push})`, background: '#111' }}>
          {scene.image && !imgErr && <Img src={staticFile(scene.image)} maxRetries={0} onError={() => setImgErr(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'sepia(25%) contrast(112%)' }} />}
        </div>
        <div style={{ width: 470, display: 'grid', gap: 22 }}>
          {bullets.map((b, i) => (
            <div key={i} style={{ fontFamily: HIST.fontSerif, fontSize: 28, fontWeight: 700, color: HIST.cream, borderLeft: `4px solid ${HIST.gold}`, paddingLeft: 16, opacity: interpolate(local, [10 + i * 10, 20 + i * 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }}>
              {b}
            </div>
          ))}
        </div>
      </div>
      {scene.bannerText && (
        <div style={{ position: 'absolute', bottom: 108, background: HIST.crimson, border: `3px solid ${HIST.gold}`, color: HIST.cream, fontFamily: HIST.fontSerif, fontWeight: 900, fontSize: 36, padding: '8px 34px', letterSpacing: '0.06em' }}>
          {scene.bannerText}
        </div>
      )}
    </AbsoluteFill>
  );
};
function b2(a: number, b: number) { return a - b; }
