import React from 'react';
import { AbsoluteFill, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Audio, Video } from '@remotion/media';
import { Caption } from '@remotion/captions';
import {
  COLORS,
  IndexCard,
  OdometerNumber,
  Polaroid,
  Pushpin,
  RedMarkerCircle,
  RedStrikethrough,
  RedYarn,
  RubberStamp,
  TypewriterLabel,
} from './components/EvidenceKit';
import {
  FlipCalendar,
  GeoBorder,
  GeoBounds,
  GeoCity,
  GeoMap,
  GeoRoute,
  GeoZone,
} from './components/GeoMap';
import { CaptionsOverlay } from './components/CaptionsOverlay';
import {
  ArtifactPedestal3D,
  ArtifactVariant,
  GlobeArc,
  GlobeCity,
  LowPolyTerrain3D,
  TerrainPalette,
} from './components/ThreeDScenes';
import { FlatMapCard } from './components/FlatMapCard';
import { GeoCity as RealGeoCity, GeoRoute as RealGeoRoute, RealGeoMap } from './components/RealGeoMap';
import { DocCinemaOverlay } from './components/DocCinemaOverlay';
import { FullscreenScene, MultiStyleSceneLayer } from './components/MultiStyleScenes';
import { StickmanScene, StickmanSceneProps } from './components/StickmanScene';
import { TacticalBattleScene, TacticalBattleProps } from './components/TacticalBattleScene';
import { EmpireMapScene, EmpireMapProps } from './components/EmpireMapScene';
import { VoxHistoryHudProps, VoxHistoryHudScene } from './components/VoxHistoryHudScene';
import { ParallaxPaintingProps, ParallaxPaintingScene } from './components/ParallaxPaintingScene';

export interface CameraKeyframe {
  frame: number;
  x: number;
  y: number;
  zoom: number;
  sfx?: string;
  sfxVolume?: number;
}

export interface IndexCardBullet {
  text: string;
  startFrame: number;
}

export interface DocumentaryItem {
  type: string;
  startFrame?: number;
  sfx?: string;
  sfxDurationFrames?: number;
  sfxVolume?: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  tilt?: number;
  image?: string;
  video?: string;
  placeholder?: string;
  caption?: string;
  /** Optional gold evidence callout shown on flatmap cards. */
  callout?: string;
  circle?: { x: number; y: number; w: number; h: number; startFrame: number };
  text?: string;
  variant?: string;
  fontSize?: number;
  from?: number;
  to?: number;
  suffix?: string;
  topLabel?: string;
  durationFrames?: number;
  label?: string;
  tiltDeg?: number;
  title?: string;
  bullets?: IndexCardBullet[];
  strikeText?: string;
  strikeFrame?: number;
  theme?: 'sepia' | 'dark' | 'blueprint';
  bounds?: GeoBounds;
  landmasses?: Array<{ points?: [number, number][]; svgPath?: string; fill?: string; stroke?: string }>;
  cities?: Array<GeoCity & Partial<RealGeoCity> & Partial<GlobeCity>>;
  borders?: GeoBorder[];
  routes?: Array<GeoRoute & Partial<RealGeoRoute>>;
  zones?: GeoZone[];
  splitFrame?: number;
  invasionFrame?: number;
  fromYear?: number;
  toYear?: number;
  headerLabel?: string;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  sag?: number;
  focusLon?: number;
  focusLat?: number;
  arcs?: GlobeArc[];
  palette?: TerrainPalette;
  center?: [number, number];
  scale?: number;
}

export interface EpisodeData {
  id: string;
  title?: string;
  chapterIndex?: number;
  totalChapters?: number;
  fps: number;
  width?: number;
  height?: number;
  durationSeconds: number;
  hasVoiceover?: boolean;
  voiceoverPath?: string;
  musicPath?: string;
  musicVolume?: number;
  scribbleSfx?: string;
  letterbox?: boolean;
  keyframes: CameraKeyframe[];
  items: DocumentaryItem[];
  captions: Caption[];
  scenes?: (FullscreenScene | ({ type: "stickman" } & StickmanSceneProps) | ({ type: "tacticalBattle" } & TacticalBattleProps) | ({ type: "empireMap" } & EmpireMapProps) | VoxHistoryHudProps | ParallaxPaintingProps)[];
}

function resolveAudioFile(file: string) {
  if (file.includes('/')) return staticFile(file);
  const withExt = /\.(mp3|wav|m4a|ogg)$/i.test(file) ? file : `${file}.mp3`;
  return staticFile(`audio/${withExt}`);
}

function getCameraTransform(frame: number, keyframes: CameraKeyframe[]) {
  if (!keyframes.length) return { camX: 960, camY: 540, zoom: 1 };
  let prev = keyframes[0];
  let next = keyframes[keyframes.length - 1];
  for (let i = 0; i < keyframes.length - 1; i++) {
    if (frame >= keyframes[i].frame && frame <= keyframes[i + 1].frame) {
      prev = keyframes[i];
      next = keyframes[i + 1];
      break;
    }
  }
  const span = next.frame - prev.frame;
  if (span <= 0) {
    return { camX: next.x, camY: next.y, zoom: next.zoom };
  }
  const raw = interpolate(frame, [prev.frame, next.frame], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const t = raw < 0.5 ? 16 * Math.pow(raw, 5) : 1 - Math.pow(-2 * raw + 2, 5) / 2;
  return {
    camX: prev.x + (next.x - prev.x) * t,
    camY: prev.y + (next.y - prev.y) * t,
    zoom: prev.zoom + (next.zoom - prev.zoom) * t,
  };
}

const ThreeDCardFrame: React.FC<{
  x: number;
  y: number;
  width: number;
  height: number;
  caption?: string;
  startFrame: number;
  tilt?: number;
  children: React.ReactNode;
}> = ({ x, y, width, height, caption, startFrame, tilt = 0, children }) => {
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
        padding: '16px 16px 46px 16px',
        background: COLORS.paper,
        boxShadow: '0 26px 64px rgba(0,0,0,0.82)',
        transform: `rotate(${tilt}deg)`,
        opacity,
      }}
    >
      <Pushpin y={10} />
      <div style={{ width: width - 32, height: height - 62, overflow: 'hidden', background: '#090b10' }}>
        {children}
      </div>
      {caption && (
        <div
          style={{
            position: 'absolute',
            bottom: 12,
            left: 20,
            fontFamily: '"Courier Prime", "Courier New", monospace',
            fontWeight: 700,
            fontSize: 16,
            color: COLORS.ink,
            letterSpacing: '0.08em',
          }}
        >
          {caption}
        </div>
      )}
    </div>
  );
};

export const DocumentaryEngine: React.FC<{ episode: EpisodeData }> = ({ episode }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const { camX, camY, zoom } = getCameraTransform(frame, episode.keyframes);
  const closeZoom = zoom >= 0.6 && zoom <= 0.92 ? 1.42 : zoom;
  const effZoom = height > width ? closeZoom * 0.72 : closeZoom;
  const musicSrc = episode.musicPath ? resolveAudioFile(episode.musicPath) : resolveAudioFile('audio/music.mp3');
  const voSrc = episode.voiceoverPath ? resolveAudioFile(episode.voiceoverPath) : staticFile('audio/voiceover.mp3');
  const scribbleSrc = episode.scribbleSfx === '' ? null : resolveAudioFile(episode.scribbleSfx || 'audio/scribble.mp3');
  const hideBoard = Boolean(episode.scenes?.some((sc) => frame >= sc.startFrame + 8 && frame < sc.endFrame - 8));
  const halfW = width / 2 / Math.max(0.25, effZoom) + 600;
  const halfH = height / 2 / Math.max(0.25, effZoom) + 500;
  const isBoxVisible = (ix: number, iy: number, iw: number, ih: number) =>
    ix + iw >= camX - halfW && ix <= camX + halfW && iy + ih >= camY - halfH && iy <= camY + halfH;

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% 50%, ${COLORS.bgCenter} 0%, ${COLORS.bgEdge} 90%)`,
        overflow: 'hidden',
      }}
    >
      {episode.musicPath !== '' && <Audio src={musicSrc} volume={episode.musicVolume ?? 0.28} loop />}
      {episode.hasVoiceover && <Audio src={voSrc} />}
      {episode.keyframes.map((kf, idx) =>
        kf.sfx ? (
          <Sequence key={`kfsfx-${idx}`} from={Math.max(0, kf.frame)} durationInFrames={35}>
            <Audio src={resolveAudioFile(kf.sfx)} volume={kf.sfxVolume ?? 0.55} />
          </Sequence>
        ) : null
      )}
      {episode.items.map((item, idx) => (
        <React.Fragment key={`sfx-${idx}`}>
          {item.sfx && (
            <Sequence from={Math.max(0, item.startFrame ?? 0)} durationInFrames={item.sfxDurationFrames ?? 35}>
              <Audio src={resolveAudioFile(item.sfx)} volume={item.sfxVolume ?? 0.72} />
            </Sequence>
          )}
          {item.circle && scribbleSrc && (
            <Sequence from={Math.max(0, item.circle.startFrame ?? 0)} durationInFrames={24}>
              <Audio src={scribbleSrc} volume={0.6} />
            </Sequence>
          )}
        </React.Fragment>
      ))}
      {!hideBoard && (
      <div
        style={{
          position: 'absolute',
          width: 5000,
          height: 3400,
          transformOrigin: '0 0',
          transform: `translate(${width / 2 - camX * effZoom}px, ${height / 2 - camY * effZoom}px) scale(${effZoom})`,
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.03) 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />
        {episode.items.map((item, idx) => {
          const sf = item.startFrame ?? 0;
          if (frame < sf) return null;
          if (item.type !== 'yarn') {
            const ix = item.x ?? 0, iy = item.y ?? 0;
            const iw = item.width || 1120, ih = item.height || 660;
            if (!isBoxVisible(ix, iy, iw, ih)) return null;
          }
          switch (item.type) {
            case 'polaroid':
              return (
                <Polaroid
                  key={idx}
                  x={item.x ?? 0}
                  y={item.y ?? 0}
                  width={item.width}
                  height={item.height}
                  tilt={item.tilt}
                  imageSrc={!item.video && item.image ? staticFile(item.image) : undefined}
                  placeholderTitle={item.placeholder}
                  caption={item.caption}
                  startFrame={sf}
                >
                  {item.video && (
                    <Video
                      src={staticFile(item.video)}
                      muted
                      objectFit="cover"
                      style={{ width: '100%', height: '100%', filter: 'sepia(55%) contrast(115%) brightness(90%)' }}
                    />
                  )}
                  {item.circle && (
                    <RedMarkerCircle
                      width={item.circle.w}
                      height={item.circle.h}
                      startFrame={item.circle.startFrame}
                      style={{ left: item.circle.x, top: item.circle.y }}
                    />
                  )}
                </Polaroid>
              );
            case 'flatmap':
              return (
                <ThreeDCardFrame
                  key={idx}
                  x={item.x ?? 0}
                  y={item.y ?? 0}
                  width={item.width || 1040}
                  height={item.height || 620}
                  caption={item.caption || 'FLAT MAP | ARCHIVE'}
                  startFrame={sf}
                  tilt={item.tilt ?? 0}
                >
                  <FlatMapCard
                    width={(item.width || 1040) - 32}
                    height={(item.height || 620) - 62}
                    center={item.center ?? [13.4, 52.52]}
                    scale={item.scale ?? 420}
                    cities={(item.cities || [])
                      .filter((c): c is GlobeCity => typeof c.lon === 'number' && typeof c.lat === 'number')
                      .map((c) => ({
                        name: c.name,
                        lon: c.lon as number,
                        lat: c.lat as number,
                        appearFrame: (c as { appearFrame?: number }).appearFrame,
                      }))}
                    routes={(item.routes || [])
                      .filter((r) => Array.isArray(r.from) && Array.isArray(r.to))
                      .map((r) => ({
                        from: r.from as [number, number],
                        to: r.to as [number, number],
                        color: r.color,
                        startFrame: r.startFrame,
                        durationFrames: r.durationFrames,
                      }))}
                    highlights={[{ match: 'Germany', color: '#c62828' }]}
                    startFrame={sf}
                    image={item.image}
                    callout={item.callout}
                  />
                </ThreeDCardFrame>
              );
            case 'terrain3d':
              return (
                <ThreeDCardFrame
                  key={idx}
                  x={item.x ?? 0}
                  y={item.y ?? 0}
                  width={item.width || 1040}
                  height={item.height || 620}
                  caption={item.caption || 'TERRAIN & CAMPAIGN VECTOR'}
                  startFrame={sf}
                  tilt={item.tilt ?? -0.8}
                >
                  {effZoom >= 0.58 ? <LowPolyTerrain3D
                    palette={item.palette}
                    width={(item.width || 1040) - 32}
                    height={(item.height || 620) - 62}
                    startFrame={sf}
                  /> : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: COLORS.paperDark, fontFamily: 'monospace', fontSize: 18 }}>[3D TERRAIN ARCHIVE]</div>}
                </ThreeDCardFrame>
              );
            case 'artifact3d':
              return (
                <ThreeDCardFrame
                  key={idx}
                  x={item.x ?? 0}
                  y={item.y ?? 0}
                  width={item.width || 560}
                  height={item.height || 430}
                  caption={item.caption || '3D ARTIFACT RECONSTRUCTION'}
                  startFrame={sf}
                  tilt={item.tilt ?? 1.4}
                >
                  {effZoom >= 0.58 ? <ArtifactPedestal3D
                    variant={item.variant as ArtifactVariant | undefined}
                    width={(item.width || 560) - 32}
                    height={(item.height || 430) - 62}
                    startFrame={sf}
                  /> : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: COLORS.paperDark, fontFamily: 'monospace', fontSize: 18 }}>[3D ARTIFACT]</div>}
                </ThreeDCardFrame>
              );
            case 'geomap':
              return (
                <RealGeoMap
                  key={idx}
                  x={item.x ?? 0}
                  y={item.y ?? 0}
                  width={item.width || 1120}
                  height={item.height || 640}
                  title={item.title}
                  center={item.center}
                  scale={item.scale}
                  cities={(item.cities || [])
                    .filter((c) => typeof c.lon === 'number' && typeof c.lat === 'number')
                    .map((c) => ({
                      name: c.name,
                      lon: c.lon as number,
                      lat: c.lat as number,
                      appearFrame: c.appearFrame,
                    }))}
                  routes={(item.routes || [])
                    .filter((r) => Array.isArray(r.from) && Array.isArray(r.to))
                    .map((r) => ({
                      from: r.from as [number, number],
                      to: r.to as [number, number],
                      color: r.color,
                      startFrame: r.startFrame,
                      durationFrames: r.durationFrames,
                    }))}
                  startFrame={sf}
                />
              );
            case 'label':
              return (
                <TypewriterLabel
                  key={idx}
                  text={item.text ?? ''}
                  startFrame={sf}
                  variant={(item.variant as 'plain' | 'blackPill' | 'redPill' | undefined) ?? 'plain'}
                  fontSize={item.fontSize}
                  style={{ position: 'absolute', left: item.x ?? 0, top: item.y ?? 0 }}
                />
              );
            case 'odometer':
              return (
                <div key={idx} style={{ position: 'absolute', left: item.x ?? 0, top: item.y ?? 0 }}>
                  <OdometerNumber
                    from={item.from ?? 0}
                    to={item.to ?? 0}
                    suffix={item.suffix}
                    topLabel={item.topLabel}
                    startFrame={sf}
                    durationFrames={item.durationFrames}
                    fontSize={item.fontSize}
                  />
                </div>
              );
            case 'stamp':
              return (
                <RubberStamp
                  key={idx}
                  label={item.label ?? ''}
                  startFrame={sf}
                  tiltDeg={item.tiltDeg}
                  fontSize={item.fontSize}
                  style={{ position: 'absolute', left: item.x ?? 0, top: item.y ?? 0, zIndex: 25 }}
                />
              );
            case 'indexCard':
              return (
                <IndexCard
                  key={idx}
                  x={item.x ?? 0}
                  y={item.y ?? 0}
                  width={item.width}
                  height={item.height}
                  tilt={item.tilt}
                  title={item.title ?? ''}
                  startFrame={sf}
                >
                  {item.bullets?.map((b: IndexCardBullet, bIdx: number) => (
                    <TypewriterLabel
                      key={bIdx}
                      text={b.text}
                      startFrame={b.startFrame}
                      variant="plain"
                      fontSize={18}
                      style={{ color: COLORS.ink, display: 'block', marginBottom: 12 }}
                    />
                  ))}
                  {item.strikeText && (
                    <div style={{ position: 'relative', display: 'inline-block' }}>
                      <TypewriterLabel
                        text={item.strikeText}
                        startFrame={(item.strikeFrame ?? sf + 30) - 25}
                        variant="blackPill"
                        fontSize={18}
                      />
                      <RedStrikethrough
                        width={145}
                        startFrame={item.strikeFrame ?? sf + 30}
                        style={{ left: 4, top: 11 }}
                      />
                    </div>
                  )}
                </IndexCard>
              );
            case 'map':
              return (
                <GeoMap
                  key={idx}
                  x={item.x ?? 0}
                  y={item.y ?? 0}
                  width={item.width}
                  height={item.height}
                  startFrame={sf}
                  title={item.title}
                  theme={item.theme}
                  bounds={item.bounds}
                  landmasses={item.landmasses}
                  cities={item.cities}
                  borders={item.borders}
                  routes={item.routes}
                  zones={item.zones}
                  splitFrame={item.splitFrame}
                  invasionFrame={item.invasionFrame}
                />
              );
            case 'calendar':
              return (
                <FlipCalendar
                  key={idx}
                  x={item.x ?? 0}
                  y={item.y ?? 0}
                  startFrame={sf}
                  fromYear={item.fromYear}
                  toYear={item.toYear}
                  headerLabel={item.headerLabel}
                />
              );
            case 'yarn':
              return (
                <RedYarn
                  key={idx}
                  x1={item.x1 ?? 0}
                  y1={item.y1 ?? 0}
                  x2={item.x2 ?? 0}
                  y2={item.y2 ?? 0}
                  startFrame={sf}
                  sag={item.sag}
                />
              );
            default:
              return null;
          }
        })}
      </div>
      )}
      {episode.scenes?.map((sc, idx) => {
        switch (sc.type) {
          case 'parallaxPainting': return <ParallaxPaintingScene key={`sc-${idx}`} scene={sc} />;
          case 'stickman': return <StickmanScene key={`sc-${idx}`} scene={sc} />;
          case 'tacticalBattle': return <TacticalBattleScene key={`sc-${idx}`} scene={sc} />;
          case 'empireMap': return <EmpireMapScene key={`sc-${idx}`} scene={sc} />;
          case 'mapHud':
          case 'paintingChart':
          case 'empireCollage':
          case 'legacyEmbers':
            return <VoxHistoryHudScene key={`sc-${idx}`} scene={sc} />;
          default:
            return <MultiStyleSceneLayer key={`sc-${idx}`} scene={sc} />;
        }
      })}
      <DocCinemaOverlay letterbox={episode.letterbox !== false} />
      <CaptionsOverlay captions={episode.captions} />
    </AbsoluteFill>
  );
};
