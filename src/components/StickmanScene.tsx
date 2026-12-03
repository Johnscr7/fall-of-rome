import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, FONTS } from './EvidenceKit';

export interface StickmanSceneProps {
  startFrame: number;
  endFrame: number;
  layout: 'lone' | 'duel' | 'march';
  headline: string;
  leftLabel?: string;
  rightLabel?: string;
  prop?: 'crown' | 'sword' | 'flag' | 'none';
  mood?: 'storm' | 'ember' | 'gold';
  bgImage?: string;
}

const StickFigure: React.FC<{
  x: number; y: number; scale?: number; walkPhase?: number; facing?: 1 | -1;
  color?: string; prop?: 'crown' | 'sword' | 'flag' | 'none'; label?: string;
}> = ({ x, y, scale = 1, walkPhase = 0, facing = 1, color = '#f4efe4', prop = 'none', label }) => {
  const legA = Math.sin(walkPhase) * 16;
  const legB = -legA;
  const armRaise = prop === 'sword' ? -26 : Math.cos(walkPhase) * 10;
  return (
    <g transform={`translate(${x}, ${y}) scale(${scale * facing}, ${scale})`}>
      <circle cx={0} cy={-78} r={19} fill={color} stroke="#14110e" strokeWidth={3} />
      {prop === 'crown' && (
        <polygon points="-14,-95 -9,-112 0,-101 9,-112 14,-95" fill="#f7d002" stroke="#14110e" strokeWidth={2} />
      )}
      <line x1={0} y1={-58} x2={0} y2={-8} stroke={color} strokeWidth={6} strokeLinecap="round" />
      <line x1={0} y1={-46} x2={-24} y2={-22 - armRaise * 0.4} stroke={color} strokeWidth={5} strokeLinecap="round" />
      <line x1={0} y1={-46} x2={26} y2={-26 + armRaise} stroke={color} strokeWidth={5} strokeLinecap="round" />
      {prop === 'sword' && (
        <line x1={26} y1={-26 + armRaise} x2={46} y2={-62 + armRaise} stroke="#eae2cf" strokeWidth={4} strokeLinecap="round" />
      )}
      {prop === 'flag' && (
        <g>
          <line x1={26} y1={-26 + armRaise} x2={26} y2={-115 + armRaise} stroke="#d4c6aa" strokeWidth={3.5} />
          <polygon points={`26,${-115 + armRaise} 72,${-102 + armRaise} 26,${-88 + armRaise}`} fill={COLORS.crimson} />
        </g>
      )}
      <line x1={0} y1={-8} x2={-15 + legA} y2={38} stroke={color} strokeWidth={5.5} strokeLinecap="round" />
      <line x1={0} y1={-8} x2={15 + legB} y2={38} stroke={color} strokeWidth={5.5} strokeLinecap="round" />
      {label && (
        <text x={0} y={66} textAnchor="middle" transform={`scale(${facing}, 1)`} fontFamily={FONTS.mono} fontSize={16} fontWeight={700} fill="#f7d002">
          {label}
        </text>
      )}
    </g>
  );
};

export const StickmanScene: React.FC<{ scene: StickmanSceneProps }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const [imgErr, setImgErr] = React.useState(false);

  if (frame < scene.startFrame || frame >= scene.endFrame) return null;
  const local = frame - scene.startFrame;
  const fade = Math.min(
    interpolate(local, [0, 8], [0, 1], { extrapolateRight: 'clamp' }),
    interpolate(scene.endFrame - frame, [0, 8], [0, 1], { extrapolateRight: 'clamp' })
  );

  const skyMap = {
    storm: 'linear-gradient(180deg, #131926 0%, #2a3447 58%, #0e0c0a 100%)',
    ember: 'linear-gradient(180deg, #2a0d0d 0%, #6b1d14 55%, #120b09 100%)',
    gold: 'linear-gradient(180deg, #1e1812 0%, #634a28 58%, #14100d 100%)',
  };
  const marchShift = interpolate(local, [0, 120], [-80, 90], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ background: skyMap[scene.mood || 'ember'], opacity: fade, zIndex: 42 }}>
      {scene.bgImage && !imgErr && (
        <Img src={staticFile(scene.bgImage)} maxRetries={0} onError={() => setImgErr(true)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.25, filter: 'sepia(50%) contrast(120%)' }} />
      )}
      <svg width="100%" height="100%" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
        {/* Painted Distant Ridges */}
        <path d="M0 720 L340 580 L680 680 L1080 540 L1480 670 L1920 590 L1920 1080 L0 1080 Z" fill="rgba(18,14,12,0.55)" />
        <path d="M0 820 Q480 760 960 810 T1920 790 L1920 1080 L0 1080 Z" fill="#110e0c" />

        {scene.layout === 'lone' && (
          <StickFigure x={960} y={710} scale={1.9} walkPhase={local * 0.08} prop={scene.prop || 'crown'} label={scene.leftLabel} />
        )}

        {scene.layout === 'duel' && (
          <>
            <StickFigure x={640 + Math.min(80, local * 1.4)} y={720} scale={1.75} walkPhase={local * 0.2} facing={1} prop={scene.prop || 'crown'} label={scene.leftLabel} />
            <StickFigure x={1280 - Math.min(80, local * 1.4)} y={720} scale={1.75} walkPhase={local * 0.2} facing={-1} color="#ffcdd2" prop="sword" label={scene.rightLabel} />
          </>
        )}

        {scene.layout === 'march' && (
          <g transform={`translate(${marchShift}, 0)`}>
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
              <StickFigure
                key={i}
                x={360 + i * 115}
                y={740 + (i % 2) * 28}
                scale={0.92 + (i % 3) * 0.08}
                walkPhase={local * 0.28 + i}
                prop={i === 9 ? 'flag' : i % 2 === 0 ? 'sword' : 'none'}
              />
            ))}
          </g>
        )}
      </svg>

      <div style={{ position: 'absolute', top: width > height ? 78 : 130, left: 0, right: 0, textAlign: 'center', padding: '0 80px' }}>
        <div style={{ display: 'inline-block', background: 'rgba(14,11,9,0.85)', borderBottom: `4px solid ${COLORS.crimson}`, color: '#f7f2e7', fontFamily: FONTS.serif, fontWeight: 900, fontSize: width > height ? 52 : 38, padding: '14px 32px' }}>
          {scene.headline}
        </div>
      </div>
    </AbsoluteFill>
  );
};
