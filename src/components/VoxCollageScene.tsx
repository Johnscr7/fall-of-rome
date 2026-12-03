import React, { useMemo } from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import countries110m from 'world-atlas/countries-110m.json';

const VOX = {
  cream: '#F5EEDB',
  slate: '#7BA3C9',
  navy: '#0E1F38',
  coral: '#F26B4D',
  ink: '#0F1A2E',
  fontHead: 'Impact, "Arial Narrow", "Bebas Neue", sans-serif',
  fontMono: '"Courier Prime", "Courier New", monospace',
};

export interface VoxCollageProps {
  type: 'voxPaper';
  startFrame: number;
  endFrame: number;
  variant?: 'heroCircle' | 'tornPaper' | 'processFlow' | 'voxMap' | 'networkSplit';
  bgTone?: 'cream' | 'slate' | 'navy';
  kicker?: string;
  headline: string;
  highlightWord?: string;
  image?: string;
  steps?: string[];
  center?: [number, number];
  scale?: number;
  cities?: { name: string; lon: number; lat: number }[];
  routes?: { from: [number, number]; to: [number, number] }[];
  bars?: { label: string; value: number; max: number }[];
}

export const VoxCollageScene: React.FC<{ scene: VoxCollageProps }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const [imgErr, setImgErr] = React.useState(false);

  const mapMemo = useMemo(() => {
    const proj = geoNaturalEarth1().center(scene.center || [14, 41]).scale(scene.scale || 980).translate([960, 560]);
    const pathGen = geoPath(proj);
    const topo = countries110m as unknown as Parameters<typeof feature>[0] & { objects: { countries: Parameters<typeof feature>[1] } };
    const countries = feature(topo, topo.objects.countries) as unknown as { features: Array<GeoJSON.Feature> };
    const lands = countries.features.map((f) => pathGen(f)).filter(Boolean) as string[];
    const pCities = (scene.cities || []).map((c) => {
      const pt = proj([c.lon, c.lat]) || [0, 0];
      return { ...c, px: pt[0], py: pt[1] };
    });
    const pRoutes = (scene.routes || []).map((r) => {
      const a = proj(r.from) || [0, 0], b = proj(r.to) || [0, 0];
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 - Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.28;
      return { d: `M ${a[0]} ${a[1]} Q ${mx} ${my} ${b[0]} ${b[1]}`, len: Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.45 };
    });
    return { lands, pCities, pRoutes };
  }, [scene.center, scene.scale, scene.cities, scene.routes]);

  if (frame < scene.startFrame || frame >= scene.endFrame) return null;
  const local = frame - scene.startFrame;
  const dur = Math.max(1, scene.endFrame - scene.startFrame);
  const fade = Math.min(interpolate(local, [0, 6], [0, 1], { extrapolateRight: 'clamp' }), interpolate(scene.endFrame - frame, [0, 6], [0, 1], { extrapolateRight: 'clamp' }));
  const pop = spring({ frame: local, fps, config: { damping: 14, stiffness: 170 } });
  const push = interpolate(local, [0, dur], [0.97, 1.05], { extrapolateRight: 'clamp' });
  const bg = VOX[scene.bgTone || (scene.variant === 'voxMap' || scene.variant === 'networkSplit' ? 'navy' : scene.variant === 'processFlow' ? 'slate' : 'cream')];
  const isDark = bg === VOX.navy;
  const variant = scene.variant || (scene.routes?.length ? 'voxMap' : scene.steps?.length ? 'processFlow' : 'heroCircle');

  if (variant === 'tornPaper') {
    const rip = interpolate(local, [0, 16], [100, 0], { extrapolateRight: 'clamp' });
    return (
      <AbsoluteFill style={{ background: VOX.coral, opacity: fade, zIndex: 42, overflow: 'hidden' }}>
        {scene.image && !imgErr && <Img src={staticFile(scene.image)} maxRetries={0} onError={() => setImgErr(true)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'grayscale(100%) contrast(125%)', opacity: 0.35 }} />}
        <div style={{ position: 'absolute', inset: 0, background: VOX.cream, clipPath: `polygon(${12 + rip}% 0%, 88% 0%, 72% 100%, ${rip}% 100%)`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 120, textAlign: 'center' }}>
          {scene.kicker && <div style={{ background: VOX.coral, color: '#fff', fontFamily: VOX.fontMono, fontWeight: 700, fontSize: 22, padding: '6px 16px', marginBottom: 18 }}>{scene.kicker}</div>}
          <div style={{ fontFamily: VOX.fontHead, fontSize: width > height ? 112 : 76, color: VOX.ink, lineHeight: 0.96, textTransform: 'uppercase', transform: 'rotate(-2deg)', maxWidth: 1180 }}>
            {scene.headline}
          </div>
          {scene.highlightWord && <div style={{ marginTop: 22, fontFamily: VOX.fontMono, fontSize: 28, fontWeight: 700, color: VOX.coral }}>{scene.highlightWord}</div>}
        </div>
      </AbsoluteFill>
    );
  }

  if (variant === 'processFlow') {
    const steps = scene.steps || ['CAUSE', 'CRISIS', 'COLLAPSE', 'AFTERMATH'];
    return (
      <AbsoluteFill style={{ background: VOX.slate, opacity: fade, zIndex: 42, padding: '64px 90px', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontFamily: VOX.fontHead, fontSize: width > height ? 88 : 62, color: VOX.ink, letterSpacing: '0.02em', textTransform: 'uppercase', textAlign: 'center' }}>
          {scene.headline}
        </div>
        <div style={{ width: 780, height: 420, border: '10px solid #F5EEDB', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', overflow: 'hidden', transform: `scale(${push})`, background: '#1e293b' }}>
          {scene.image && !imgErr && <Img src={staticFile(scene.image)} maxRetries={0} onError={() => setImgErr(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'grayscale(100%) contrast(120%)' }} />}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 26, marginBottom: 42 }}>
          {steps.map((st, idx) => {
            const active = local >= idx * 14;
            return (
              <React.Fragment key={idx}>
                <div style={{ width: 148, height: 148, borderRadius: '50%', background: active ? VOX.cream : 'rgba(245,238,219,0.45)', border: idx === 2 ? `6px solid ${VOX.coral}` : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 14, fontFamily: VOX.fontHead, fontSize: 24, color: VOX.ink, boxShadow: '0 10px 24px rgba(0,0,0,0.2)', transform: `scale(${active ? 1 : 0.85})` }}>
                  {st}
                </div>
                {idx < steps.length - 1 && <div style={{ width: 54, borderTop: `4px dashed ${VOX.ink}`, opacity: 0.7 }} />}
              </React.Fragment>
            );
          })}
        </div>
      </AbsoluteFill>
    );
  }

  if (variant === 'voxMap') {
    return (
      <AbsoluteFill style={{ background: VOX.navy, opacity: fade, zIndex: 42 }}>
        <svg width="100%" height="100%" viewBox="0 0 1920 1080" style={{ transform: `scale(${push})` }}>
          {mapMemo.lands.map((d, i) => <path key={i} d={d} fill="#EAE0C8" stroke={VOX.navy} strokeWidth={1.2} />)}
          {mapMemo.pRoutes.map((rt, i) => {
            const prog = interpolate(local, [10 + i * 12, 42 + i * 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
            return <path key={i} d={rt.d} fill="none" stroke={VOX.coral} strokeWidth={6} strokeDasharray="14 10" strokeDashoffset={rt.len * (1 - prog)} />;
          })}
          {mapMemo.pCities.map((c, i) => (
            <g key={i}>
              <circle cx={c.px} cy={c.py} r={14} fill={VOX.coral} stroke={VOX.cream} strokeWidth={3} />
              <rect x={c.px + 18} y={c.py - 18} width={c.name.length * 14 + 24} height={34} fill={VOX.cream} />
              <text x={c.px + 30} y={c.py + 6} fontFamily={VOX.fontHead} fontSize={22} fill={VOX.ink}>{c.name.toUpperCase()}</text>
            </g>
          ))}
        </svg>
        <div style={{ position: 'absolute', top: 52, left: 0, right: 0, textAlign: 'center', fontFamily: VOX.fontHead, fontSize: 84, color: VOX.cream, textTransform: 'uppercase', textShadow: '0 6px 24px rgba(0,0,0,0.6)' }}>
          {scene.headline}
        </div>
        {scene.highlightWord && (
          <div style={{ position: 'absolute', bottom: 110, right: 80, background: VOX.cream, color: VOX.ink, fontFamily: VOX.fontHead, fontSize: 36, padding: '10px 24px', boxShadow: '0 12px 30px rgba(0,0,0,0.5)' }}>
            {scene.highlightWord}
          </div>
        )}
      </AbsoluteFill>
    );
  }

  const circleScale = interpolate(pop, [0, 1], [0.55, 1]);
  return (
    <AbsoluteFill style={{ background: bg, opacity: fade, zIndex: 42, padding: '72px 100px', flexDirection: width > height ? 'row' : 'column', alignItems: 'center', justifyContent: 'space-between', gap: 48 }}>
      <div style={{ flex: 1, zIndex: 2 }}>
        {scene.kicker && <div style={{ display: 'inline-block', background: VOX.coral, color: '#fff', fontFamily: VOX.fontMono, fontWeight: 700, fontSize: 20, padding: '6px 14px', marginBottom: 20 }}>{scene.kicker}</div>}
        <div style={{ fontFamily: VOX.fontHead, fontSize: width > height ? 92 : 64, color: isDark ? VOX.cream : VOX.ink, lineHeight: 0.98, textTransform: 'uppercase' }}>
          {scene.headline}
        </div>
        {scene.highlightWord && (
          <div style={{ display: 'inline-block', marginTop: 22, background: VOX.coral, color: '#fff', fontFamily: VOX.fontHead, fontSize: 44, padding: '6px 20px' }}>
            {scene.highlightWord}
          </div>
        )}
        {scene.bars && scene.bars.length > 0 && (
          <div style={{ marginTop: 32, display: 'grid', gap: 16, maxWidth: 680 }}>
            {scene.bars.map((b, i) => {
              const bw = interpolate(local, [12 + i * 8, 36 + i * 8], [0, Math.min(100, (b.value / Math.max(1, b.max)) * 100)], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
              return (
                <div key={b.label}>
                  <div style={{ fontFamily: VOX.fontMono, fontSize: 18, fontWeight: 700, color: isDark ? VOX.cream : VOX.ink, marginBottom: 4 }}>{b.label}</div>
                  <div style={{ height: 28, background: 'rgba(15,26,46,0.14)' }}><div style={{ height: '100%', width: `${bw}%`, background: i === 0 ? VOX.coral : VOX.navy }} /></div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div style={{ flex: 1, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
        <div style={{ position: 'absolute', width: 560, height: 560, borderRadius: '50%', background: VOX.coral, transform: `scale(${circleScale})` }} />
        {scene.image && !imgErr && (
          <div style={{ width: 520, height: 520, borderRadius: '50%', overflow: 'hidden', border: `12px solid ${VOX.cream}`, position: 'relative', boxShadow: '0 24px 60px rgba(0,0,0,0.4)', transform: `scale(${push})` }}>
            <Img src={staticFile(scene.image)} maxRetries={0} onError={() => setImgErr(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'grayscale(100%) contrast(125%)' }} />
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
