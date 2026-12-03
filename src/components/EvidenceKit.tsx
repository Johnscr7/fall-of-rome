import React from 'react';
import { Img, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { Video } from '@remotion/media';

export const COLORS = {
  bgCenter: '#1e1a16',
  bgEdge: '#0b0908',
  paper: '#eae2cf',
  paperDark: '#d4c6aa',
  ink: '#1a1613',
  crimson: '#c62828',
  crimsonDark: '#8e1b1b',
  gold: '#b89b5e',
};

export const FONTS = {
  mono: '"Courier Prime", "Courier New", monospace',
  serif: '"Playfair Display", Georgia, serif',
};

export const Pushpin: React.FC<{ x?: number | string; y?: number | string }> = ({
  x = '50%',
  y = 10,
}) => (
  <div
    style={{
      position: 'absolute',
      left: x,
      top: y,
      transform: 'translate(-50%, -50%)',
      width: 18,
      height: 18,
      borderRadius: '50%',
      background: `radial-gradient(circle at 35% 30%, #ff6b6b, ${COLORS.crimson} 60%, #5c0a0a 100%)`,
      boxShadow: '2px 5px 7px rgba(0,0,0,0.65)',
      zIndex: 20,
    }}
  />
);

export const TypewriterLabel: React.FC<{
  text: string;
  startFrame?: number;
  charsPerFrame?: number;
  variant?: 'plain' | 'blackPill' | 'redPill';
  fontSize?: number;
  style?: React.CSSProperties;
}> = ({
  text,
  startFrame = 0,
  charsPerFrame = 0.65,
  variant = 'plain',
  fontSize = 20,
  style,
}) => {
  const frame = useCurrentFrame();
  if (frame < startFrame) return null;
  const elapsed = Math.max(0, frame - startFrame);
  const visibleCount = Math.min(text.length, Math.floor(elapsed * charsPerFrame));
  const isDone = visibleCount >= text.length;
  const shown = text.slice(0, visibleCount);

  const pillStyles: Record<string, React.CSSProperties> = {
    plain: { color: COLORS.paper, background: 'transparent', padding: 0 },
    blackPill: {
      color: '#f7f3e9',
      background: '#11100e',
      padding: '5px 12px',
      boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
    },
    redPill: {
      color: '#ffffff',
      background: COLORS.crimson,
      padding: '5px 12px',
      boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
    },
  };

  return (
    <div
      style={{
        display: 'inline-block',
        fontFamily: FONTS.mono,
        fontWeight: 700,
        fontSize,
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        ...pillStyles[variant],
        ...style,
      }}
    >
      {shown}
      {!isDone && <span style={{ color: COLORS.crimson }}>_</span>}
    </div>
  );
};

export const OdometerNumber: React.FC<{
  from: number;
  to: number;
  suffix?: string;
  topLabel?: string;
  startFrame?: number;
  durationFrames?: number;
  showRedDot?: boolean;
  fontSize?: number;
}> = ({
  from,
  to,
  suffix = '',
  topLabel,
  startFrame = 0,
  durationFrames = 30,
  showRedDot = true,
  fontSize = 110,
}) => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [startFrame, startFrame + durationFrames], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
  const current = Math.round(from + (to - from) * eased);
  const lineW = interpolate(eased, [0, 1], [0, 140]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', color: COLORS.paper }}>
      {topLabel && (
        <TypewriterLabel text={topLabel} startFrame={startFrame} fontSize={22} style={{ marginBottom: 10, opacity: 0.9 }} />
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
        <div style={{ width: lineW, height: 2, background: 'rgba(234,226,207,0.45)' }} />
        <div style={{ fontFamily: FONTS.serif, fontSize, fontWeight: 800, lineHeight: 1, letterSpacing: '-0.02em' }}>
          {current.toLocaleString()}
          {suffix && <span style={{ fontSize: fontSize * 0.45, marginLeft: 10 }}>{suffix}</span>}
          {showRedDot && progress > 0.9 && <span style={{ color: COLORS.crimson }}>.</span>}
        </div>
        <div style={{ width: lineW, height: 2, background: 'rgba(234,226,207,0.45)' }} />
      </div>
    </div>
  );
};

export const RubberStamp: React.FC<{
  label: string;
  startFrame: number;
  tiltDeg?: number;
  fontSize?: number;
  style?: React.CSSProperties;
}> = ({ label, startFrame, tiltDeg = -8, fontSize = 32, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < startFrame) return null;

  const local = frame - startFrame;
  const slam = spring({ frame: local, fps, config: { damping: 14, stiffness: 280, mass: 0.7 } });
  const scale = interpolate(slam, [0, 1], [1.65, 1]);
  const opacity = interpolate(local, [0, 3], [0, 0.92], { extrapolateRight: 'clamp' });
  const shakeX = local < 5 ? Math.sin(local * 12) * (5 - local) * 1.5 : 0;

  return (
    <div
      style={{
        display: 'inline-block',
        border: `4px solid ${COLORS.crimson}`,
        outline: `2px solid ${COLORS.crimson}`,
        outlineOffset: 3,
        padding: '6px 18px',
        color: COLORS.crimson,
        fontFamily: FONTS.mono,
        fontWeight: 900,
        fontSize,
        letterSpacing: '0.12em',
        textTransform: 'uppercase',
        background: 'rgba(198,40,40,0.06)',
        transform: `translateX(${shakeX}px) rotate(${tiltDeg}deg) scale(${scale})`,
        opacity,
        ...style,
      }}
    >
      {label}
    </div>
  );
};

export const RedMarkerCircle: React.FC<{
  width: number;
  height: number;
  startFrame: number;
  durationFrames?: number;
  style?: React.CSSProperties;
}> = ({ width, height, startFrame, durationFrames = 18, style }) => {
  const frame = useCurrentFrame();
  if (frame < startFrame) return null;
  const progress = interpolate(frame, [startFrame, startFrame + durationFrames], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const perimeter = 2 * Math.PI * ((width + height) / 4);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: 'absolute', pointerEvents: 'none', overflow: 'visible', ...style }}>
      <ellipse
        cx={width / 2}
        cy={height / 2}
        rx={width / 2 - 4}
        ry={height / 2 - 4}
        fill="none"
        stroke={COLORS.crimson}
        strokeWidth={5}
        strokeLinecap="round"
        strokeDasharray={perimeter}
        strokeDashoffset={perimeter * (1 - progress)}
      />
    </svg>
  );
};

export const RedStrikethrough: React.FC<{
  width: number;
  startFrame: number;
  durationFrames?: number;
  style?: React.CSSProperties;
}> = ({ width, startFrame, durationFrames = 12, style }) => {
  const frame = useCurrentFrame();
  if (frame < startFrame) return null;
  const progress = interpolate(frame, [startFrame, startFrame + durationFrames], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <svg width={width} height={14} style={{ position: 'absolute', pointerEvents: 'none', ...style }}>
      <line x1={0} y1={8} x2={width * progress} y2={6} stroke={COLORS.crimson} strokeWidth={5} strokeLinecap="round" />
    </svg>
  );
};

export const RedYarn: React.FC<{
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  startFrame: number;
  durationFrames?: number;
  sag?: number;
}> = ({ x1, y1, x2, y2, startFrame, durationFrames = 24, sag = 70 }) => {
  const frame = useCurrentFrame();
  if (frame < startFrame) return null;
  const progress = interpolate(frame, [startFrame, startFrame + durationFrames], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const midX = (x1 + x2) / 2;
  const midY = Math.max(y1, y2) + sag;
  const pathLength = Math.hypot(x2 - x1, y2 - y1) * 1.35;
  return (
    <svg style={{ position: 'absolute', left: 0, top: 0, width: 5000, height: 3400, pointerEvents: 'none', zIndex: 15 }}>
      <path
        d={`M ${x1} ${y1} Q ${midX} ${midY} ${x2} ${y2}`}
        fill="none"
        stroke={COLORS.crimson}
        strokeWidth={3.5}
        strokeDasharray={pathLength}
        strokeDashoffset={pathLength * (1 - progress)}
        style={{ filter: 'drop-shadow(0px 4px 4px rgba(0,0,0,0.6))' }}
      />
    </svg>
  );
};

export const Polaroid: React.FC<{
  x: number;
  y: number;
  width?: number;
  height?: number;
  tilt?: number;
  imageSrc?: string;
  videoSrc?: string;
  placeholderTitle?: string;
  caption?: string;
  startFrame?: number;
  children?: React.ReactNode;
}> = ({ x, y, width = 560, height = 380, tilt = -1.5, imageSrc, videoSrc, placeholderTitle = 'ARCHIVE PHOTO', caption, startFrame = 0, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [imgFailed, setImgFailed] = React.useState(false);
  React.useEffect(() => {
    setImgFailed(false);
  }, [imageSrc]);

  if (frame < startFrame) return null;

  const enter = spring({ frame: Math.max(0, frame - startFrame), fps, config: { damping: 16, stiffness: 140 } });
  const scale = interpolate(enter, [0, 1], [1.08, 1]);
  const opacity = interpolate(frame, [startFrame, startFrame + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const kenBurns = interpolate(frame - startFrame, [0, 300], [1, 1.06], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width,
        padding: '22px 22px 54px 22px',
        background: COLORS.paper,
        boxShadow: '0 22px 48px rgba(0,0,0,0.72)',
        transform: `rotate(${tilt}deg) scale(${scale})`,
        opacity,
      }}
    >
      <Pushpin y={11} />
      <div style={{ width: '100%', height, overflow: 'hidden', background: '#221c16', position: 'relative', border: '1px solid rgba(0,0,0,0.2)' }}>
        {videoSrc ? (
          <Video
            src={videoSrc}
            muted
            loop
            objectFit="cover"
            style={{ width: '100%', height: '100%', filter: 'sepia(50%) contrast(118%) brightness(88%)' }}
          />
        ) : imageSrc && !imgFailed ? (
          <Img
            src={imageSrc}
            maxRetries={0}
            onError={() => setImgFailed(true)}
            style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'sepia(55%) contrast(115%) brightness(88%)', transform: `scale(${kenBurns})` }}
          />
        ) : (
          <div
            style={{
              width: '100%',
              height: '100%',
              background: 'radial-gradient(circle at 50% 40%, #4b3f31 0%, #1c1611 85%)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              transform: `scale(${kenBurns})`,
              color: COLORS.paperDark,
              fontFamily: FONTS.mono,
              textAlign: 'center',
              padding: 24,
            }}
          >
            <div style={{ fontSize: 16, letterSpacing: '0.14em', opacity: 0.85 }}>[{placeholderTitle}]</div>
            <div style={{ fontSize: 12, opacity: 0.5, marginTop: 6 }}>ARCHIVE FILE • VISUAL RECORD</div>
          </div>
        )}
        {children}
      </div>
      {caption && (
        <div style={{ position: 'absolute', bottom: 14, left: 24, fontFamily: FONTS.mono, fontSize: 16, fontWeight: 700, color: COLORS.ink, letterSpacing: '0.06em' }}>
          {caption}
        </div>
      )}
    </div>
  );
};

export const IndexCard: React.FC<{
  x: number;
  y: number;
  width?: number;
  height?: number;
  tilt?: number;
  title: string;
  startFrame?: number;
  children?: React.ReactNode;
}> = ({ x, y, width = 460, height = 290, tilt = 1.2, title, startFrame = 0, children }) => {
  const frame = useCurrentFrame();
  if (frame < startFrame) return null;
  const opacity = interpolate(frame, [startFrame, startFrame + 8], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width,
        height,
        background: `repeating-linear-gradient(to bottom, ${COLORS.paper} 0px, ${COLORS.paper} 34px, rgba(120,105,85,0.22) 35px)`,
        padding: '32px 28px',
        boxShadow: '0 18px 40px rgba(0,0,0,0.65)',
        transform: `rotate(${tilt}deg)`,
        opacity,
      }}
    >
      <Pushpin y={12} />
      <div style={{ fontFamily: FONTS.serif, fontSize: 30, fontWeight: 800, color: COLORS.ink, borderBottom: `2px solid ${COLORS.ink}`, paddingBottom: 6, marginBottom: 14 }}>
        {title}
      </div>
      {children}
    </div>
  );
};
