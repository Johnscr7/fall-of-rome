import React, { useMemo } from 'react';
import * as THREE from 'three';
import { ThreeCanvas } from '@remotion/three';
import { interpolate, useCurrentFrame } from 'remotion';
import { feature } from 'topojson-client';
import countries110m from 'world-atlas/countries-110m.json';

export interface GlobeCity { name: string; lon: number; lat: number; }
export interface GlobeArc { from: [number, number]; to: [number, number]; color?: string; }

function latLonToVec3(lon: number, lat: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  return new THREE.Vector3(-radius * Math.sin(phi) * Math.cos(theta), radius * Math.cos(phi), radius * Math.sin(phi) * Math.sin(theta));
}

const GlobeSceneContent: React.FC<{
  focusLon: number; focusLat: number; cities: GlobeCity[]; arcs: GlobeArc[]; startFrame: number;
}> = ({ focusLon, focusLat, cities, arcs, startFrame }) => {
  const frame = useCurrentFrame();
  const local = Math.max(0, frame - startFrame);

  const worldLineGeo = useMemo(() => {
    const topo = countries110m as unknown as Parameters<typeof feature>[0] & { objects: { countries: Parameters<typeof feature>[1] } };
    const geo = feature(topo, topo.objects.countries) as unknown as {
      features: Array<{ geometry: { type: string; coordinates: number[][][] | number[][][][] } }>;
    };
    const positions: number[] = [];
    const pushRing = (ring: number[][]) => {
      for (let i = 0; i < ring.length - 1; i++) {
        const a = latLonToVec3(ring[i][0], ring[i][1], 2.02);
        const b = latLonToVec3(ring[i + 1][0], ring[i + 1][1], 2.02);
        positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    };
    for (const f of geo.features) {
      if (f.geometry.type === 'Polygon') {
        for (const r of f.geometry.coordinates as number[][][]) pushRing(r);
      } else if (f.geometry.type === 'MultiPolygon') {
        for (const p of f.geometry.coordinates as number[][][][]) for (const r of p) pushRing(r);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return g;
  }, []);

  const starGeo = useMemo(() => {
    const pts: number[] = [];
    for (let i = 0; i < 320; i++) {
      const a = (i * 137.5 * Math.PI) / 180;
      const r = 9 + (i % 7) * 1.4;
      pts.push(Math.cos(a) * r, ((i % 29) - 14) * 0.7, Math.sin(a) * r - 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);

  const arcMeshes = useMemo(() => arcs.map((arc) => {
    const p1 = latLonToVec3(arc.from[0], arc.from[1], 2.03);
    const p2 = latLonToVec3(arc.to[0], arc.to[1], 2.03);
    const mid = p1.clone().add(p2).multiplyScalar(0.5).normalize().multiplyScalar(2.65);
    return { curve: new THREE.QuadraticBezierCurve3(p1, mid, p2), color: arc.color || '#e53935' };
  }), [arcs]);

  const rotY = ((-90 - focusLon) * Math.PI) / 180 + interpolate(local, [0, 240], [-0.28, 0.22], { extrapolateRight: 'clamp' });
  const rotX = (focusLat * 0.45 * Math.PI) / 180;

  return (
    <>
      <color attach="background" args={['#090b10']} />
      <ambientLight intensity={0.45} />
      <directionalLight position={[5, 4, 5]} intensity={1.8} color="#ffd8a8" />
      <pointLight position={[-5, -3, 3]} intensity={0.9} color="#3b82f6" />
      <points geometry={starGeo}><pointsMaterial size={0.05} color="#eae2cf" transparent opacity={0.65} /></points>
      <group rotation={[rotX, rotY, 0]}>
        <mesh><sphereGeometry args={[2, 48, 48]} /><meshStandardMaterial color="#111622" roughness={0.85} metalness={0.15} /></mesh>
        <mesh><sphereGeometry args={[2.008, 24, 16]} /><meshBasicMaterial color="#2a354d" wireframe transparent opacity={0.22} /></mesh>
        <lineSegments geometry={worldLineGeo}><lineBasicMaterial color="#d4c6aa" transparent opacity={0.78} /></lineSegments>
        {cities.map((c, idx) => {
          const pos = latLonToVec3(c.lon, c.lat, 2.04);
          const pulse = 1 + 0.35 * Math.sin(local * 0.18 + idx);
          return <mesh key={c.name} position={[pos.x, pos.y, pos.z]} scale={[pulse, pulse, pulse]}><sphereGeometry args={[0.045, 16, 16]} /><meshBasicMaterial color="#ff5252" /></mesh>;
        })}
        {arcMeshes.map((m, idx) => {
          const prog = interpolate(local, [12 + idx * 14, 48 + idx * 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          const pts = m.curve.getPoints(48).slice(0, Math.max(2, Math.floor(prog * 48)));
          const tip = pts[pts.length - 1];
          return (
            <group key={idx}>
              <mesh geometry={new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.022, 8, false)}><meshBasicMaterial color={m.color} /></mesh>
              {prog > 0.05 && <mesh position={[tip.x, tip.y, tip.z]}><sphereGeometry args={[0.055, 12, 12]} /><meshBasicMaterial color="#ffd54f" /></mesh>}
            </group>
          );
        })}
      </group>
    </>
  );
};

export const GlobeArcs3D: React.FC<{
  width?: number; height?: number; focusLon?: number; focusLat?: number; cities?: GlobeCity[]; arcs?: GlobeArc[]; startFrame?: number;
}> = ({ width = 1120, height = 640, focusLon = 14, focusLat = 41, cities = [], arcs = [], startFrame = 0 }) => (
  <ThreeCanvas width={width} height={height} camera={{ position: [0, 0.3, 5.1], fov: 38 }}>
    <GlobeSceneContent focusLon={focusLon} focusLat={focusLat} cities={cities} arcs={arcs} startFrame={startFrame} />
  </ThreeCanvas>
);

export type TerrainPalette = 'alpine' | 'desert' | 'ocean';
export type ArtifactVariant = 'crown' | 'atom' | 'rocket' | 'monolith';

const TERRAIN_COLORS: Record<TerrainPalette, { land: string; water: string }> = {
  alpine: { land: '#8f754e', water: '#1b3448' },
  desert: { land: '#c29b61', water: '#2b4754' },
  ocean: { land: '#4a5c4d', water: '#11293d' },
};

const LowPolyContent: React.FC<{ startFrame: number; palette: TerrainPalette }> = ({ startFrame, palette }) => {
  const frame = useCurrentFrame();
  const local = Math.max(0, frame - startFrame);
  const colors = TERRAIN_COLORS[palette] || TERRAIN_COLORS.alpine;

  const terrainGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(9, 6, 26, 18);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const scaleH = palette === 'ocean' ? 0.38 : 1.0;
      const ridge = (Math.sin(x * 0.9) * Math.cos(z * 0.85) * 0.75 + Math.sin(x * 1.9 + 1.2) * 0.25 + (Math.abs(x) < 1.2 ? 0.35 : -0.15)) * scaleH;
      pos.setY(i, Math.max(-0.28, ridge));
    }
    geo.computeVertexNormals();
    return geo;
  }, [palette]);

  const arrowProg = interpolate(local, [10, 65], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const camOrbit = interpolate(local, [0, 180], [-0.35, 0.35], { extrapolateRight: 'clamp' });
  const arrowCurve = useMemo(() => new THREE.CatmullRomCurve3([new THREE.Vector3(-2.6, 0.65, 1.4), new THREE.Vector3(-0.8, 1.25, 0.2), new THREE.Vector3(1.1, 0.95, -0.5), new THREE.Vector3(2.3, 0.75, -0.9)]), []);
  const arrowPts = arrowCurve.getPoints(40).slice(0, Math.max(2, Math.floor(arrowProg * 40)));

  return (
    <>
      <color attach="background" args={['#14110f']} />
      <fog attach="fog" args={['#14110f', 7, 16]} />
      <ambientLight intensity={0.45} />
      <directionalLight position={[5, 6, 3]} intensity={2.1} color="#ffcf87" />
      <directionalLight position={[-4, 3, -4]} intensity={0.7} color="#5c7cfa" />
      <group rotation={[0, camOrbit, 0]}>
        <mesh geometry={terrainGeo}><meshStandardMaterial color={colors.land} flatShading roughness={0.85} /></mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.08, 0]}><planeGeometry args={[14, 14]} /><meshStandardMaterial color={colors.water} roughness={0.25} metalness={0.4} /></mesh>
        <mesh position={[-2.6, 0.35, 1.4]}><cylinderGeometry args={[0.14, 0.18, 0.7, 6]} /><meshStandardMaterial color="#d4c6aa" flatShading /></mesh>
        <mesh position={[2.3, 0.45, -0.9]}><cylinderGeometry args={[0.18, 0.24, 0.9, 6]} /><meshStandardMaterial color="#c62828" flatShading /></mesh>
        <mesh geometry={new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arrowPts), 24, 0.08, 8, false)}><meshStandardMaterial color="#e53935" emissive="#7f1d1d" emissiveIntensity={0.6} /></mesh>
      </group>
    </>
  );
};

export const LowPolyTerrain3D: React.FC<{ width?: number; height?: number; startFrame?: number; palette?: TerrainPalette }> = ({
  width = 1120, height = 640, startFrame = 0, palette = 'alpine',
}) => (
  <ThreeCanvas width={width} height={height} camera={{ position: [0, 3.8, 6.4], fov: 38 }}>
    <LowPolyContent startFrame={startFrame} palette={palette} />
  </ThreeCanvas>
);

const ArtifactContent: React.FC<{ startFrame: number; variant: ArtifactVariant }> = ({ startFrame, variant }) => {
  const frame = useCurrentFrame();
  const local = Math.max(0, frame - startFrame);
  const spin = local * 0.025;
  const explode = interpolate(local, [18, 55], [0, 0.5], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const dustGeo = useMemo(() => {
    const pts: number[] = [];
    for (let i = 0; i < 90; i++) pts.push(Math.sin(i * 4.1) * 2.5, ((i % 19) - 9) * 0.25, Math.cos(i * 2.7) * 2.5);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);

  return (
    <>
      <color attach="background" args={['#100e0c']} />
      <ambientLight intensity={0.35} />
      <spotLight position={[2.5, 5, 3]} angle={0.5} penumbra={0.6} intensity={35} color="#ffd180" />
      <pointLight position={[-3, 2, -2]} intensity={8} color="#c62828" />
      <points geometry={dustGeo} rotation={[0, local * 0.004, 0]}><pointsMaterial size={0.035} color="#eae2cf" transparent opacity={0.45} /></points>
      <group rotation={[0.18, spin, 0]}>
        <mesh position={[0, -1.1, 0]}><cylinderGeometry args={[1.1, 1.25, 0.35, 32]} /><meshStandardMaterial color="#1f1b18" roughness={0.6} metalness={0.3} /></mesh>
        {variant === 'crown' && (
          <>
            <mesh position={[0, -0.05 + explode * 0.2, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.72, 0.11, 16, 48]} /><meshStandardMaterial color="#d4af37" roughness={0.22} metalness={0.88} /></mesh>
            {[0, 1, 2, 3, 4, 5].map((i) => {
              const a = (i * Math.PI * 2) / 6;
              return <mesh key={i} position={[Math.cos(a) * 0.72, 0.18 + explode * 0.55, Math.sin(a) * 0.72]}><coneGeometry args={[0.11, 0.36, 4]} /><meshStandardMaterial color="#d4af37" roughness={0.22} metalness={0.88} /></mesh>;
            })}
            <mesh position={[0, 0.22 + explode * 0.9, 0]}><octahedronGeometry args={[0.24, 0]} /><meshStandardMaterial color="#c62828" roughness={0.2} metalness={0.5} /></mesh>
          </>
        )}
        {variant === 'atom' && (
          <>
            <mesh position={[0, 0.1, 0]}><sphereGeometry args={[0.28 + explode * 0.15, 24, 24]} /><meshStandardMaterial color="#ff7043" emissive="#c62828" emissiveIntensity={0.8} /></mesh>
            {[[0.5, 0.4, 0], [-0.5, -0.4, 0.5], [1.1, 0.2, -0.4]].map((r, i) => (
              <mesh key={i} position={[0, 0.1, 0]} rotation={r as [number, number, number]}><torusGeometry args={[0.9 + explode * 0.35, 0.035, 12, 64]} /><meshStandardMaterial color="#eae2cf" metalness={0.7} roughness={0.3} /></mesh>
            ))}
          </>
        )}
        {variant === 'rocket' && (
          <>
            <mesh position={[0, -0.1, 0]}><cylinderGeometry args={[0.22, 0.28, 1.35, 24]} /><meshStandardMaterial color="#e0ded8" metalness={0.6} roughness={0.35} /></mesh>
            <mesh position={[0, 0.78 + explode * 0.45, 0]}><coneGeometry args={[0.22, 0.48, 24]} /><meshStandardMaterial color="#c62828" roughness={0.3} metalness={0.4} /></mesh>
            {[0, 1, 2].map((i) => {
              const a = (i * Math.PI * 2) / 3;
              return <mesh key={i} position={[Math.cos(a) * 0.3, -0.58 - explode * 0.2, Math.sin(a) * 0.3]}><boxGeometry args={[0.08, 0.4, 0.26]} /><meshStandardMaterial color="#c62828" /></mesh>;
            })}
          </>
        )}
        {variant === 'monolith' && (
          <>
            <mesh position={[0, -0.05, 0]}><boxGeometry args={[0.52, 1.45, 0.52]} /><meshStandardMaterial color="#b8a274" flatShading roughness={0.85} /></mesh>
            <mesh position={[0, 0.92 + explode * 0.45, 0]} rotation={[0, Math.PI / 4, 0]}><coneGeometry args={[0.37, 0.45, 4]} /><meshStandardMaterial color="#d4af37" metalness={0.8} roughness={0.25} /></mesh>
          </>
        )}
      </group>
    </>
  );
};

export const ArtifactPedestal3D: React.FC<{ width?: number; height?: number; startFrame?: number; variant?: ArtifactVariant }> = ({
  width = 560, height = 430, startFrame = 0, variant = 'crown',
}) => (
  <ThreeCanvas width={width} height={height} camera={{ position: [0, 0.7, 4.1], fov: 36 }}>
    <ArtifactContent startFrame={startFrame} variant={variant} />
  </ThreeCanvas>
);
