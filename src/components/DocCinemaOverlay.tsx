import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';

export const DocCinemaOverlay: React.FC<{ letterbox?: boolean }> = ({ letterbox = true }) => {
  const frame = useCurrentFrame();
  const grainShiftX = ((frame * 37) % 120) - 60;
  const grainShiftY = ((frame * 53) % 120) - 60;
  const leakOpacity = 0.08 + 0.05 * Math.sin(frame * 0.05);
  const leakPos = interpolate(frame % 240, [0, 240], [-20, 120]);

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 90 }}>
      {/* Warm Projector Light Leak */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(circle at ${leakPos}% 15%, rgba(255,165,79,${leakOpacity}) 0%, transparent 45%)`,
          mixBlendMode: 'screen',
        }}
      />

      {/* Subtle Animated Film Grain */}
      <div
        style={{
          position: 'absolute',
          inset: -80,
          opacity: 0.06,
          transform: `translate(${grainShiftX}px, ${grainShiftY}px)`,
          backgroundImage:
            'repeating-radial-gradient(circle at 17% 32%, rgba(255,255,255,0.6) 0, rgba(0,0,0,0.6) 1px, transparent 2px)',
          backgroundSize: '6px 6px',
        }}
      />

      {/* Cinema Vignette */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          boxShadow: 'inset 0 0 180px rgba(0,0,0,0.72)',
        }}
      />

      {/* Subtle Doc Cinema Letterbox Bars */}
      {letterbox && (
        <>
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 34, background: '#050404' }} />
          <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 34, background: '#050404' }} />
        </>
      )}
    </AbsoluteFill>
  );
};
