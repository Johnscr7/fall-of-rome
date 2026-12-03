import React from 'react';
import { AbsoluteFill, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { Audio } from '@remotion/media';
import { COLORS, IndexCard, OdometerNumber, Polaroid, RedMarkerCircle, RedStrikethrough, RedYarn, RubberStamp, TypewriterLabel } from './components/EvidenceKit';
import { FlipCalendar, RomanMap } from './components/RomanMap';

const CAMERA_KEYFRAMES = [
  { frame: 0, x: 900, y: 650, zoom: 1.18 },
  { frame: 180, x: 900, y: 650, zoom: 1.05 },
  { frame: 300, x: 2350, y: 650, zoom: 1.0 },
  { frame: 660, x: 2350, y: 1600, zoom: 0.95 },
  { frame: 1080, x: 3750, y: 1450, zoom: 1.05 },
  { frame: 1440, x: 2400, y: 1250, zoom: 0.44 },
  { frame: 1650, x: 900, y: 650, zoom: 1.15 },
];

function getCameraTransform(frame: number) {
  let prev = CAMERA_KEYFRAMES[0];
  let next = CAMERA_KEYFRAMES[CAMERA_KEYFRAMES.length - 1];
  for (let i = 0; i < CAMERA_KEYFRAMES.length - 1; i++) {
    if (frame >= CAMERA_KEYFRAMES[i].frame && frame <= CAMERA_KEYFRAMES[i + 1].frame) {
      prev = CAMERA_KEYFRAMES[i];
      next = CAMERA_KEYFRAMES[i + 1];
      break;
    }
  }
  const raw = interpolate(frame, [prev.frame, next.frame], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const t = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
  return {
    camX: prev.x + (next.x - prev.x) * t,
    camY: prev.y + (next.y - prev.y) * t,
    zoom: prev.zoom + (next.zoom - prev.zoom) * t,
  };
}

export const FallOfRome: React.FC<{ enableAudio?: boolean }> = ({ enableAudio = false }) => {
  const frame = useCurrentFrame();
  const { camX, camY, zoom } = getCameraTransform(frame);

  return (
    <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 50%, ${COLORS.bgCenter} 0%, ${COLORS.bgEdge} 90%)`, overflow: 'hidden' }}>
      {enableAudio && (
        <>
          <Audio src={staticFile('audio/voiceover.mp3')} />
          <Audio src={staticFile('audio/music.mp3')} volume={0.22} />
        </>
      )}
      <div
        style={{
          position: 'absolute',
          width: 5000,
          height: 3400,
          transformOrigin: '0 0',
          transform: `translate(${960 - camX * zoom}px, ${540 - camY * zoom}px) scale(${zoom})`,
        }}
      >
        <div style={{ position: 'absolute', inset: 0, backgroundImage: 'radial-gradient(rgba(255,255,255,0.03) 1px, transparent 1px)', backgroundSize: '40px 40px' }} />

        <Polaroid x={580} y={360} width={640} height={410} tilt={-1.8} placeholderTitle="IMPERIAL PURPLE ROBES & CROWN" caption="RAVENNA • IMPERIAL PALACE" startFrame={0}>
          <RedMarkerCircle width={170} height={110} startFrame={95} style={{ left: 235, top: 135 }} />
        </Polaroid>
        <TypewriterLabel text="4 SEPTEMBER 476 AD" startFrame={15} variant="blackPill" fontSize={22} style={{ position: 'absolute', left: 590, top: 305 }} />
        <TypewriterLabel text="LAST WESTERN EMPEROR" startFrame={140} variant="redPill" fontSize={20} style={{ position: 'absolute', left: 1270, top: 470 }} />

        <div style={{ position: 'absolute', left: 1980, top: 190 }}>
          <OdometerNumber from={476} to={117} suffix="AD" topLabel="PEAK OF ROME" startFrame={315} durationFrames={35} fontSize={95} />
        </div>
        <RomanMap x={1790} y={420} startFrame={340} splitFrame={480} invasionFrame={720} />
        <TypewriterLabel text="POPULATION: ~55,000,000" startFrame={400} variant="blackPill" fontSize={18} style={{ position: 'absolute', left: 1810, top: 1110 }} />
        <RubberStamp label="EMPIRE DIVIDED" startFrame={530} tiltDeg={-7} fontSize={34} style={{ position: 'absolute', left: 2150, top: 690, zIndex: 25 }} />

        <IndexCard x={1520} y={1360} width={520} height={330} tilt={1.6} title="INTERNAL COLLAPSE" startFrame={670}>
          <TypewriterLabel text="• SILVER COIN DEBASEMENT" startFrame={690} variant="plain" fontSize={18} style={{ color: COLORS.ink, display: 'block', marginBottom: 12 }} />
          <TypewriterLabel text="• 26 EMPERORS IN 50 YEARS" startFrame={740} variant="plain" fontSize={18} style={{ color: COLORS.ink, display: 'block', marginBottom: 12 }} />
          <TypewriterLabel text="• PLAGUE & TAX COLLAPSE" startFrame={790} variant="plain" fontSize={18} style={{ color: COLORS.ink, display: 'block', marginBottom: 18 }} />
          <div style={{ position: 'relative', display: 'inline-block' }}>
            <TypewriterLabel text="PAX ROMANA" startFrame={830} variant="blackPill" fontSize={18} />
            <RedStrikethrough width={145} startFrame={860} style={{ left: 4, top: 11 }} />
          </div>
        </IndexCard>

        <Polaroid x={2260} y={1340} width={580} height={370} tilt={-2.2} placeholderTitle="VISIGOTHS SACK ROME" caption="FIRST SACK IN 800 YEARS" startFrame={840} />
        <RubberStamp label="SACKED • 410 AD" startFrame={910} tiltDeg={-10} fontSize={34} style={{ position: 'absolute', left: 2370, top: 1510, zIndex: 25 }} />

        <FlipCalendar x={3460} y={1080} startFrame={1090} />
        <Polaroid x={3280} y={1320} width={420} height={320} tilt={-2} placeholderTitle="ROMULUS AUGUSTULUS (AGE 16)" caption="ROMULUS AUGUSTULUS" startFrame={1120} />
        <Polaroid x={3830} y={1300} width={420} height={320} tilt={2.5} placeholderTitle="ODOACER (GERMANIC KING)" caption="ODOACER • KING OF ITALY" startFrame={1190} />
        <RubberStamp label="DEPOSED" startFrame={1290} tiltDeg={-9} fontSize={40} style={{ position: 'absolute', left: 3360, top: 1480, zIndex: 25 }} />

        <RedYarn x1={900} y1={370} x2={2350} y2={430} startFrame={330} sag={90} />
        <RedYarn x1={2350} y1={430} x2={2550} y2={1350} startFrame={850} sag={60} />
        <RedYarn x1={1780} y1={1370} x2={2550} y2={1350} startFrame={870} sag={50} />
        <RedYarn x1={2550} y1={1350} x2={3490} y2={1330} startFrame={1130} sag={110} />
        <RedYarn x1={3490} y1={1330} x2={4040} y2={1310} startFrame={1220} sag={65} />

        <div style={{ position: 'absolute', left: 2050, top: 1920 }}>
          <OdometerNumber from={117} to={476} suffix="AD" topLabel="WESTERN EMPIRE" startFrame={1450} durationFrames={35} fontSize={120} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
