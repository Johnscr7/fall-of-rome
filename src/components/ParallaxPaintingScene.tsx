import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

export interface ParallaxPaintingProps {
  type: 'parallaxPainting';
  startFrame: number;
  endFrame: number;
  image: string;
  charImage?: string;
  fgImage?: string;
  badgeText?: string;
  subBadgeText?: string;
  framed?: boolean;
  cameraMove?: 'pushIn' | 'panRight' | 'dollyZoom';
  particles?: 'embers' | 'snow' | 'dust';
  arrowTo?: { x: number; y: number };
}

export const ParallaxPaintingScene: React.FC<{ scene: ParallaxPaintingProps }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [errMain, setErrMain] = React.useState(false);

  if (frame < scene.startFrame || frame >= scene.endFrame) return null;
  const local = frame - scene.startFrame;
  const dur = Math.max(1, scene.endFrame - scene.startFrame);
  const fade = Math.min(
    interpolate(local, [0, 8], [0, 1], { extrapolateRight: 'clamp' }),
    interpolate(scene.endFrame - frame, [0, 8], [0, 1], { extrapolateRight: 'clamp' })
  );

  // Smooth cubic camera motion (mimics stacked AE Orbit Nulls from video_4)
  const rawT = interpolate(local, [0, dur], [0, 1], { extrapolateRight: 'clamp' });
  const ease = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

  const move = scene.cameraMove || 'pushIn';
  const bgScale = move === 'dollyZoom' ? interpolate(ease, [0, 1], [1.14, 1.02]) : interpolate(ease, [0, 1], [1.03, 1.11]);
  const midScale = interpolate(ease, [0, 1], [1.04, 1.18]);
  const fgScale = interpolate(ease, [0, 1], [1.06, 1.27]);

  const bgShiftX = move === 'panRight' ? interpolate(ease, [0, 1], [-22, 22]) : interpolate(ease, [0, 1], [-8, 8]);
  const midShiftX = move === 'panRight' ? interpolate(ease, [0, 1], [-48, 48]) : interpolate(ease, [0, 1], [-16, 16]);
  const fgShiftX = move === 'panRight' ? interpolate(ease, [0, 1], [-78, 78]) : interpolate(ease, [0, 1], [-28, 28]);

  const badgePop = spring({ frame: Math.max(0, local - 10), fps, config: { damping: 14, stiffness: 160 } });
  const arrowProg = interpolate(local, [14, 34], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const particleColor = scene.particles === 'snow' ? '#e8eef5' : scene.particles === 'dust' ? '#dfd1b2' : '#ff9838';
  const motes = Array.from({ length: 24 }, (_, i) => {
    const px = ((i * 173 + local * (scene.particles === 'snow' ? 1.2 : 0.7)) % 1920);
    const py = scene.particles === 'snow'
      ? ((i * 97 + local * 3.2) % 1080)
      : (1080 - ((i * 113 + local * 2.4) % 1080));
    const r = 2 + (i % 4);
    return { px, py, r, op: 0.25 + (i % 5) * 0.1 };
  });

  const frameBoxStyle: React.CSSProperties = scene.framed
    ? {
        width: 1480,
        height: 850,
        border: '18px solid #ebe0c6',
        outline: '4px dashed #6b1d1d',
        outlineOffset: -10,
        boxShadow: '0 32px 90px rgba(0,0,0,0.85)',
        overflow: 'hidden',
        position: 'relative',
      }
    : { width: '100%', height: '100%', position: 'relative', overflow: 'hidden' };

  return (
    <AbsoluteFill
      style={{
        background: scene.framed
          ? 'radial-gradient(circle at 50% 45%, #751818 0%, #2d0909 100%)'
          : '#0d0a08',
        opacity: fade,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 43,
      }}
    >
      <div style={frameBoxStyle}>
        {/* LAYER 1: Distant Background Plane */}
        {!errMain && (
          <Img
            src={staticFile(scene.image)}
            maxRetries={0}
            onError={() => setErrMain(true)}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: 'sepia(18%) contrast(108%) brightness(86%)',
              transform: `translate3d(${bgShiftX}px, 0, 0) scale(${bgScale})`,
            }}
          />
        )}

        {/* LAYER 2: Midground / Character Plane (separate PNG if provided, else soft vignette-masked center depth boost) */}
        {scene.charImage ? (
          <Img
            src={staticFile(scene.charImage)}
            maxRetries={0}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              filter: 'drop-shadow(0 24px 40px rgba(0,0,0,0.8))',
              transform: `translate3d(${midShiftX}px, ${Math.sin(local * 0.06) * 3}px, 0) scale(${midScale})`,
            }}
          />
        ) : !errMain ? (
          <Img
            src={staticFile(scene.image)}
            maxRetries={0}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              WebkitMaskImage: 'radial-gradient(circle at 50% 48%, rgba(0,0,0,0.95) 26%, transparent 62%)',
              maskImage: 'radial-gradient(circle at 50% 48%, rgba(0,0,0,0.95) 26%, transparent 62%)',
              transform: `translate3d(${midShiftX}px, 0, 0) scale(${midScale})`,
            }}
          />
        ) : null}

        {/* LAYER 3: Foreground Framing Plane */}
        {scene.fgImage && (
          <Img
            src={staticFile(scene.fgImage)}
            maxRetries={0}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: `translate3d(${fgShiftX}px, 0, 0) scale(${fgScale})`,
            }}
          />
        )}

        {/* Embedded Canvas Brush + Halftone Overlay */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            opacity: 0.14,
            mixBlendMode: 'overlay',
            backgroundImage:
              'radial-gradient(rgba(0,0,0,0.65) 1px, transparent 1px), repeating-linear-gradient(45deg, rgba(255,235,200,0.2) 0, rgba(255,235,200,0.2) 1px, transparent 3px)',
            backgroundSize: '4px 4px, 8px 8px',
            pointerEvents: 'none',
          }}
        />

        {/* Atmospheric Embers / Snow / Dust Motes */}
        <svg width="100%" height="100%" viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          {motes.map((m, i) => (
            <circle key={i} cx={m.px} cy={m.py} r={m.r} fill={particleColor} opacity={m.op} />
          ))}
          {scene.arrowTo && (
            <path
              d={`M 360 720 Q 520 560 ${scene.arrowTo.x} ${scene.arrowTo.y}`}
              fill="none"
              stroke="#f4ead2"
              strokeWidth={6}
              strokeDasharray={900}
              strokeDashoffset={900 * (1 - arrowProg)}
              strokeLinecap="round"
            />
          )}
        </svg>

        {/* Weathered Crimson & Gold Callout Badge (video_4 DEC 1799 / LE PREMIER CONSUL style) */}
        {scene.badgeText && (
          <div
            style={{
              position: 'absolute',
              left: 64,
              top: 76,
              background: 'linear-gradient(135deg, #8b1e1e 0%, #581010 100%)',
              border: '3px solid #d6b15e',
              boxShadow: '0 14px 36px rgba(0,0,0,0.78)',
              padding: '10px 26px',
              transform: `scale(${interpolate(badgePop, [0, 1], [0.82, 1])}) rotate(-1deg)`,
            }}
          >
            <div style={{ fontFamily: '"Playfair Display", Georgia, serif', fontSize: 48, fontWeight: 900, color: '#f3dfb0', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              {scene.badgeText}
            </div>
            {scene.subBadgeText && (
              <div style={{ fontFamily: '"Courier Prime", monospace', fontSize: 18, fontWeight: 700, color: '#f4ead2', marginTop: 2 }}>
                {scene.subBadgeText}
              </div>
            )}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
