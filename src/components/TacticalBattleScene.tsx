import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { COLORS, FONTS } from './EvidenceKit';

export interface TacticalUnit {
  id: string;
  side: 'blue' | 'red';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  angle?: number;
  label?: string;
}

export interface TacticalBattleProps {
  startFrame: number;
  endFrame: number;
  title: string;
  clockText?: string;
  units: TacticalUnit[];
  flashPoints?: { x: number; y: number; offset: number }[];
}

export const TacticalBattleScene: React.FC<{ scene: TacticalBattleProps }> = ({ scene }) => {
  const frame = useCurrentFrame();
  if (frame < scene.startFrame || frame >= scene.endFrame) return null;

  const local = frame - scene.startFrame;
  const dur = Math.max(1, scene.endFrame - scene.startFrame);
  const fade = Math.min(
    interpolate(local, [0, 8], [0, 1], { extrapolateRight: 'clamp' }),
    interpolate(scene.endFrame - frame, [0, 8], [0, 1], { extrapolateRight: 'clamp' })
  );
  const moveT = interpolate(local, [10, dur - 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const eased = moveT < 0.5 ? 2 * moveT * moveT : 1 - Math.pow(-2 * moveT + 2, 2) / 2;
  const camZoom = interpolate(local, [0, dur], [1.0, 1.07], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ background: '#171912', opacity: fade, zIndex: 42 }}>
      <svg width="100%" height="100%" viewBox="0 0 1920 1080" style={{ transform: `scale(${camZoom})` }}>
        <defs>
          <radialGradient id="terrainLight" cx="50%" cy="48%" r="60%">
            <stop offset="0%" stopColor="#6c7344" />
            <stop offset="60%" stopColor="#3c4227" />
            <stop offset="100%" stopColor="#12140d" />
          </radialGradient>
        </defs>
        <rect width="1920" height="1080" fill="url(#terrainLight)" />
        {/* Topographic Contour Ridges & Winding River */}
        <ellipse cx="960" cy="420" rx="640" ry="210" fill="none" stroke="rgba(255,255,220,0.09)" strokeWidth="2" />
        <ellipse cx="960" cy="420" rx="440" ry="135" fill="none" stroke="rgba(255,255,220,0.12)" strokeWidth="2" />
        <path d="M 0 640 Q 480 580 960 660 T 1920 600" fill="none" stroke="#243a47" strokeWidth="26" opacity="0.75" />
        <path d="M 960 0 L 945 1080" fill="none" stroke="rgba(218,205,175,0.22)" strokeWidth="10" strokeDasharray="16 10" />

        {/* Regimental Flag Blocks */}
        {scene.units.map((u) => {
          const cx = u.x1 + (u.x2 - u.x1) * eased;
          const cy = u.y1 + (u.y2 - u.y1) * eased;
          const fill = u.side === 'blue' ? '#1e40af' : '#b91c1c';
          const trim = u.side === 'blue' ? '#93c5fd' : '#fca5a5';
          return (
            <g key={u.id} transform={`translate(${cx}, ${cy}) rotate(${u.angle || 0})`}>
              <rect x={-32} y={-14} width={64} height={28} fill={fill} stroke="#eae2cf" strokeWidth={2} />
              <line x1={-32} y1={-14} x2={32} y2={14} stroke={trim} strokeWidth={1.5} opacity={0.7} />
              <line x1={32} y1={-14} x2={-32} y2={14} stroke={trim} strokeWidth={1.5} opacity={0.7} />
              {u.label && (
                <text x={0} y={32} textAnchor="middle" fontFamily={FONTS.mono} fontSize={14} fontWeight={700} fill="#eae2cf">
                  {u.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Artillery Flash Bursts */}
        {(scene.flashPoints || []).map((fp, i) => {
          const fl = local - fp.offset;
          if (fl < 0 || fl > 18) return null;
          const r = interpolate(fl, [0, 6, 18], [6, 46, 0]);
          const op = interpolate(fl, [0, 6, 18], [0.9, 1, 0]);
          return (
            <g key={i} opacity={op}>
              <circle cx={fp.x} cy={fp.y} r={r} fill="#fbbf24" />
              <circle cx={fp.x} cy={fp.y} r={r * 0.5} fill="#ffffff" />
            </g>
          );
        })}
      </svg>

      {/* Top-Right Battle Clock (Epic History TV signature) */}
      {scene.clockText && (
        <div style={{ position: 'absolute', top: 54, right: 64, fontFamily: FONTS.serif, fontSize: 64, fontWeight: 900, color: '#f7f2e7', textShadow: '0 4px 18px rgba(0,0,0,0.85)' }}>
          {scene.clockText}
        </div>
      )}

      {/* Bottom-Left Tactical Title */}
      <div style={{ position: 'absolute', bottom: 130, left: 64, background: 'rgba(14,11,9,0.86)', borderLeft: `5px solid ${COLORS.crimson}`, padding: '10px 20px', color: '#f7f2e7', fontFamily: FONTS.mono, fontWeight: 700, fontSize: 22, letterSpacing: '0.08em' }}>
        {scene.title}
      </div>
    </AbsoluteFill>
  );
};
