import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Video } from '@remotion/media';
import { COLORS, FONTS } from './EvidenceKit';
import { ArtifactPedestal3D, ArtifactVariant, GlobeArc, GlobeArcs3D, GlobeCity, LowPolyTerrain3D, TerrainPalette } from './ThreeDScenes';

export type FullscreenScene =
  | { type: 'voxPaper'; startFrame: number; endFrame: number; kicker: string; headline: string; highlightWord?: string; bars?: { label: string; value: number; max: number }[] }
  | { type: 'splitScreen'; startFrame: number; endFrame: number; leftTitle: string; leftSub: string; rightTitle: string; rightSub: string }
  | { type: 'newspaper'; startFrame: number; endFrame: number; masthead?: string; dateLine: string; headline: string; subhead: string }
  | { type: 'fullBleed'; startFrame: number; endFrame: number; image?: string; quote: string; label?: string }
  | { type: 'aiVideo'; startFrame: number; endFrame: number; video?: string; fallbackImage?: string; headline?: string; kicker?: string }
  | { type: 'splitContrast'; startFrame: number; endFrame: number; leftImage?: string; rightImage?: string; leftLabel: string; rightLabel: string }
  | { type: 'fullscreen3d'; startFrame: number; endFrame: number; mode: 'globe' | 'terrain' | 'artifact'; title?: string; focusLon?: number; focusLat?: number; cities?: GlobeCity[]; arcs?: GlobeArc[]; palette?: TerrainPalette; variant?: ArtifactVariant };

export const MultiStyleSceneLayer: React.FC<{ scene: FullscreenScene }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const [imgErr, setImgErr] = React.useState(false);

  if (frame < scene.startFrame || frame >= scene.endFrame) return null;
  const local = frame - scene.startFrame;
  const fadeIn = interpolate(local, [0, 8], [0, 1], { extrapolateRight: 'clamp' });
  const fadeOut = interpolate(scene.endFrame - frame, [0, 8], [0, 1], { extrapolateRight: 'clamp' });
  const opacity = Math.min(fadeIn, fadeOut);


  if (scene.type === 'aiVideo') {
    const push = interpolate(local, [0, 120], [1.0, 1.07], { extrapolateRight: 'clamp' });
    return (
      <AbsoluteFill style={{ background: '#080706', opacity, zIndex: 40 }}>
        {scene.video ? (
          <Video src={staticFile(scene.video)} muted style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${push})` }} />
        ) : scene.fallbackImage && !imgErr ? (
          <Img src={staticFile(scene.fallbackImage)} maxRetries={0} onError={() => setImgErr(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'contrast(112%) brightness(75%)', transform: `scale(${push})` }} />
        ) : null}
        <AbsoluteFill style={{ background: 'linear-gradient(to top, rgba(8,7,6,0.88) 0%, transparent 45%)', justifyContent: 'flex-end', padding: '0 80px 130px' }}>
          {scene.kicker && <div style={{ display: 'inline-block', alignSelf: 'flex-start', background: COLORS.crimson, color: '#fff', fontFamily: FONTS.mono, fontWeight: 700, fontSize: 18, padding: '4px 12px', marginBottom: 12 }}>{scene.kicker}</div>}
          {scene.headline && <div style={{ fontFamily: FONTS.serif, fontSize: width > height ? 54 : 38, fontWeight: 900, color: '#f7f2e7', textShadow: '0 4px 20px rgba(0,0,0,0.9)' }}>{scene.headline}</div>}
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }

  if (scene.type === 'splitContrast') {
    const push = interpolate(local, [0, 100], [1.0, 1.06], { extrapolateRight: 'clamp' });
    return (
      <AbsoluteFill style={{ opacity, flexDirection: width > height ? 'row' : 'column', zIndex: 40 }}>
        <div style={{ flex: 1, position: 'relative', overflow: 'hidden', background: 'linear-gradient(135deg, #5c3d1e 0%, #1c1309 100%)', borderRight: width > height ? '4px solid #f5c542' : 'none' }}>
          {scene.leftImage && <Img src={staticFile(scene.leftImage)} maxRetries={0} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'sepia(20%) saturate(120%) brightness(82%)', transform: `scale(${push})` }} />}
          <div style={{ position: 'absolute', bottom: 130, left: 48, background: 'rgba(14,11,9,0.85)', borderLeft: '4px solid #f5c542', padding: '10px 18px', fontFamily: FONTS.serif, fontSize: 34, fontWeight: 900, color: '#f5c542' }}>{scene.leftLabel}</div>
        </div>
        <div style={{ flex: 1, position: 'relative', overflow: 'hidden', background: 'linear-gradient(135deg, #1b2430 0%, #090b0f 100%)' }}>
          {scene.rightImage && <Img src={staticFile(scene.rightImage)} maxRetries={0} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'saturate(45%) contrast(120%) brightness(65%)', transform: `scale(${push})` }} />}
          <div style={{ position: 'absolute', bottom: 130, right: 48, background: 'rgba(14,11,9,0.85)', borderRight: `4px solid ${COLORS.crimson}`, padding: '10px 18px', fontFamily: FONTS.serif, fontSize: 34, fontWeight: 900, color: '#eae2cf' }}>{scene.rightLabel}</div>
        </div>
      </AbsoluteFill>
    );
  }

  if (scene.type === 'voxPaper') {
    const wipe = interpolate(local, [10, 26], [0, 100], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const slide = spring({ frame: local, fps, config: { damping: 16, stiffness: 140 } });
    const ty = interpolate(slide, [0, 1], [35, 0]);
    return (
      <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 35%, #f7f2e7 0%, #e5dac3 100%)', opacity, padding: '90px 120px', justifyContent: 'center', zIndex: 40 }}>
        <div style={{ transform: `translateY(${ty}px)`, maxWidth: 1500 }}>
          <div style={{ display: 'inline-block', background: '#14110e', color: '#f7d002', fontFamily: FONTS.mono, fontWeight: 700, fontSize: 22, padding: '6px 14px', letterSpacing: '0.1em', marginBottom: 24 }}>
            {scene.kicker}
          </div>
          <div style={{ fontFamily: FONTS.serif, fontSize: width > height ? 74 : 56, fontWeight: 900, color: '#171411', lineHeight: 1.12, position: 'relative' }}>
            {scene.headline}
          </div>
          {scene.highlightWord && (
            <div style={{ position: 'relative', display: 'inline-block', marginTop: 22, padding: '6px 16px', fontFamily: FONTS.serif, fontWeight: 900, fontSize: 44, color: '#14110e' }}>
              <div style={{ position: 'absolute', inset: 0, width: `${wipe}%`, background: '#f7d002', zIndex: -1 }} />
              {scene.highlightWord}
            </div>
          )}
          {scene.bars && scene.bars.length > 0 && (
            <div style={{ marginTop: 42, display: 'grid', gap: 18, maxWidth: 960 }}>
              {scene.bars.map((b, i) => {
                const bw = interpolate(local, [16 + i * 8, 42 + i * 8], [0, Math.min(100, (b.value / Math.max(1, b.max)) * 100)], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
                return (
                  <div key={b.label}>
                    <div style={{ fontFamily: FONTS.mono, fontSize: 18, fontWeight: 700, color: '#2b241d', marginBottom: 6 }}>{b.label}</div>
                    <div style={{ height: 26, background: 'rgba(20,17,14,0.12)', width: '100%' }}>
                      <div style={{ height: '100%', width: `${bw}%`, background: i === 0 ? COLORS.crimson : '#1e1a16' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </AbsoluteFill>
    );
  }

  if (scene.type === 'splitScreen') {
    const split = spring({ frame: local, fps, config: { damping: 16, stiffness: 130 } });
    const leftX = interpolate(split, [0, 1], [-220, 0]);
    const rightX = interpolate(split, [0, 1], [220, 0]);
    const flexDir = width > height ? 'row' : 'column';
    return (
      <AbsoluteFill style={{ opacity, flexDirection: flexDir, zIndex: 40 }}>
        <div style={{ flex: 1, background: 'linear-gradient(135deg, #2a0e0e 0%, #120909 100%)', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 72, transform: `translateX(${leftX}px)`, borderRight: width > height ? '4px solid #f7d002' : 'none' }}>
          <div style={{ fontFamily: FONTS.serif, fontSize: 64, fontWeight: 900, color: '#f7d002', marginBottom: 18 }}>{scene.leftTitle}</div>
          <div style={{ fontFamily: FONTS.mono, fontSize: 26, color: '#eae2cf', lineHeight: 1.4 }}>{scene.leftSub}</div>
        </div>
        <div style={{ flex: 1, background: 'linear-gradient(135deg, #eae2cf 0%, #cab996 100%)', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 72, transform: `translateX(${rightX}px)` }}>
          <div style={{ fontFamily: FONTS.serif, fontSize: 64, fontWeight: 900, color: '#14110e', marginBottom: 18 }}>{scene.rightTitle}</div>
          <div style={{ fontFamily: FONTS.mono, fontSize: 26, color: '#2d241b', lineHeight: 1.4 }}>{scene.rightSub}</div>
        </div>
      </AbsoluteFill>
    );
  }

  if (scene.type === 'newspaper') {
    const zoom = interpolate(local, [0, 75], [0.94, 1.07], { extrapolateRight: 'clamp' });
    const lineW = interpolate(local, [18, 36], [0, 100], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return (
      <AbsoluteFill style={{ background: '#14110e', alignItems: 'center', justifyContent: 'center', opacity, zIndex: 40 }}>
        <div style={{ width: width > height ? 1180 : 920, background: '#ebe3d0', color: '#14110e', padding: '44px 56px', boxShadow: '0 30px 90px rgba(0,0,0,0.85)', transform: `scale(${zoom}) rotate(-0.8deg)` }}>
          <div style={{ borderBottom: '4px double #14110e', paddingBottom: 10, display: 'flex', justifyContent: 'space-between', fontFamily: FONTS.mono, fontSize: 16, fontWeight: 700 }}>
            <span>{scene.masthead || 'HISTORICAL CHRONICLE'}</span>
            <span>{scene.dateLine}</span>
          </div>
          <div style={{ fontFamily: FONTS.serif, fontSize: width > height ? 78 : 54, fontWeight: 900, lineHeight: 1.05, margin: '26px 0 18px', textTransform: 'uppercase' }}>
            {scene.headline}
          </div>
          <div style={{ height: 6, width: `${lineW}%`, background: COLORS.crimson, marginBottom: 22 }} />
          <div style={{ fontFamily: FONTS.mono, fontSize: 24, lineHeight: 1.45, color: '#2c241b' }}>{scene.subhead}</div>
        </div>
      </AbsoluteFill>
    );
  }

  if (scene.type === 'fullBleed') {
    const ken = interpolate(local, [0, 120], [1, 1.09], { extrapolateRight: 'clamp' });
    return (
      <AbsoluteFill style={{ background: '#090807', opacity, zIndex: 40 }}>
        {scene.image && !imgErr && (
          <Img src={staticFile(scene.image)} maxRetries={0} onError={() => setImgErr(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'sepia(35%) contrast(115%) brightness(58%)', transform: `scale(${ken})` }} />
        )}
        <AbsoluteFill style={{ background: 'linear-gradient(to top, rgba(8,7,6,0.92) 10%, rgba(8,7,6,0.35) 55%, rgba(8,7,6,0.8) 100%)', justifyContent: 'center', alignItems: 'center', padding: 110, textAlign: 'center' }}>
          {scene.label && <div style={{ background: COLORS.crimson, color: '#fff', fontFamily: FONTS.mono, fontWeight: 700, fontSize: 20, padding: '6px 16px', marginBottom: 24 }}>{scene.label}</div>}
          <div style={{ fontFamily: FONTS.serif, fontSize: width > height ? 68 : 48, fontWeight: 900, color: '#f7f2e7', maxWidth: 1380, lineHeight: 1.18, textShadow: '0 8px 32px rgba(0,0,0,0.9)' }}>
            {scene.quote}
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ background: '#090b10', opacity, zIndex: 40 }}>
      {scene.mode === 'globe' && (
        <GlobeArcs3D width={width} height={height} focusLon={scene.focusLon} focusLat={scene.focusLat} cities={scene.cities} arcs={scene.arcs} startFrame={scene.startFrame} />
      )}
      {scene.mode === 'terrain' && (
        <LowPolyTerrain3D width={width} height={height} palette={scene.palette} startFrame={scene.startFrame} />
      )}
      {scene.mode === 'artifact' && (
        <ArtifactPedestal3D width={width} height={height} variant={scene.variant} startFrame={scene.startFrame} />
      )}
      {scene.title && (
        <div style={{ position: 'absolute', top: 64, left: 72, background: 'rgba(14,11,9,0.86)', borderLeft: `5px solid ${COLORS.crimson}`, color: '#eae2cf', fontFamily: FONTS.mono, fontWeight: 700, fontSize: 22, padding: '10px 18px', letterSpacing: '0.08em' }}>
          {scene.title}
        </div>
      )}
    </AbsoluteFill>
  );
};
