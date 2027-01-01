import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { TrackId } from '../types/game';
import { getTrackData, TrackRuntimeData } from '../tracks/trackMath';
import { getBaliStonePbr, getBrickPbr, getWoodPlanksPbr } from './pbrTextures';

/** Deterministic PRNG for reproducible prop placement */
function createRng(seedStr: string) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Verifies a world (x, z) point stays well outside EVERY section of the track */
function isClearOfTrack(
  track: TrackRuntimeData,
  x: number,
  z: number,
  minClearance: number
): boolean {
  const minSq = minClearance * minClearance;
  const { samples } = track;
  for (let i = 0; i < samples.length; i += 2) {
    const p = samples[i].point;
    const dx = x - p.x;
    const dz = z - p.z;
    if (dx * dx + dz * dz < minSq) return false;
  }
  return true;
}

function getSplineFrame(track: TrackRuntimeData, t: number) {
  const wrappedT = ((t % 1) + 1) % 1;
  const point = track.curve.getPointAt(wrappedT);
  const tangent = track.curve.getTangentAt(wrappedT).normalize();
  const right = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
  const yaw = Math.atan2(tangent.x, tangent.z);
  return { point, tangent, right, yaw };
}

function createBannerTexture(
  title: string,
  subtitle: string,
  bgTop: string,
  bgBottom: string,
  textColor = '#ffffff'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgTop;
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = bgBottom;
  ctx.fillRect(0, 64, 512, 64);

  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 504, 120);

  ctx.fillStyle = textColor;
  ctx.font = 'bold 40px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 44);

  ctx.fillStyle = bgBottom === '#f8fafc' ? '#b91c1c' : '#fef08a';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(subtitle, 256, 94);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ============================================================================
 * 1. GAPURA KOTA PROPS (Detailed Brick Gapura, Warung, Detailed Ruko, Lamps)
 * ============================================================================ */

const Gapura17Arch: React.FC<{
  track: TrackRuntimeData;
  t: number;
  title: string;
  subtitle: string;
}> = ({ track, t, title, subtitle }) => {
  const frame = useMemo(() => getSplineFrame(track, t), [track, t]);
  const brickPbr = useMemo(() => getBrickPbr(), []);
  const bannerTex = useMemo(
    () => createBannerTexture(title, subtitle, '#dc2626', '#f8fafc', '#ffffff'),
    [title, subtitle]
  );

  useEffect(() => () => bannerTex.dispose(), [bannerTex]);

  const pillarOffset = track.wallOffset + 2.6;
  const spanWidth = pillarOffset * 2;
  const archHeight = 8.4;

  const flags = useMemo(() => {
    const count = 14;
    return Array.from({ length: count }, (_, idx) => {
      const frac = (idx + 0.5) / count - 0.5;
      return {
        x: frac * (spanWidth - 2.8),
        color: idx % 2 === 0 ? '#dc2626' : '#f8fafc',
      };
    });
  }, [spanWidth]);

  return (
    <group position={[frame.point.x, frame.point.y, frame.point.z]} rotation={[0, frame.yaw, 0]}>
      {/* Twin Monumental Brick & Stucco Stepped Gate Pillars */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * pillarOffset, 0, 0]}>
          {/* Wide lower stepped masonry plinth */}
          <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
            <boxGeometry args={[2.8, 1.1, 2.8]} />
            <meshStandardMaterial
              map={brickPbr.map}
              bumpMap={brickPbr.bumpMap}
              bumpScale={0.07}
              roughnessMap={brickPbr.roughnessMap}
              roughness={1}
            />
          </mesh>
          {/* Molded white cornice collar */}
          <mesh position={[0, 1.25, 0]} castShadow>
            <boxGeometry args={[2.45, 0.32, 2.45]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.55} />
          </mesh>
          {/* Brick lower shaft with red glaze */}
          <mesh position={[0, 3.25, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.85, 3.7, 1.85]} />
            <meshStandardMaterial
              color="#ef4444"
              map={brickPbr.map}
              bumpMap={brickPbr.bumpMap}
              bumpScale={0.06}
              roughnessMap={brickPbr.roughnessMap}
              roughness={1}
            />
          </mesh>
          {/* 4 Decorative cylindrical corner columns framing the pillar */}
          {[
            [-0.9, -0.9],
            [0.9, -0.9],
            [-0.9, 0.9],
            [0.9, 0.9],
          ].map(([cx, cz], ci) => (
            <mesh key={ci} position={[cx, 3.25, cz]} castShadow>
              <cylinderGeometry args={[0.16, 0.18, 3.7, 8]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.45} />
            </mesh>
          ))}
          {/* Mid stepped cornice */}
          <mesh position={[0, 5.25, 0]} castShadow>
            <boxGeometry args={[2.25, 0.35, 2.25]} />
            <meshStandardMaterial color="#dc2626" roughness={0.5} />
          </mesh>
          {/* White stucco upper shaft */}
          <mesh position={[0, 6.85, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.55, 2.9, 1.55]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.5} />
          </mesh>
          {/* Stepped tiered finial roof + gold dome */}
          <mesh position={[0, 8.55, 0]} castShadow>
            <boxGeometry args={[2.15, 0.55, 2.15]} />
            <meshStandardMaterial color="#dc2626" roughness={0.45} />
          </mesh>
          <mesh position={[0, 9.25, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[1.35, 1.0, 4]} />
            <meshStandardMaterial color="#b91c1c" roughness={0.5} />
          </mesh>
          <mesh position={[0, 10.05, 0]} castShadow>
            <sphereGeometry args={[0.45, 12, 12]} />
            <meshStandardMaterial
              color="#fbbf24"
              emissive="#d97706"
              emissiveIntensity={0.4}
              metalness={0.7}
              roughness={0.22}
            />
          </mesh>
          {/* Diagonal arch support knee-brace */}
          <mesh position={[-side * 1.65, 7.1, 0]} rotation={[0, 0, side * 0.65]} castShadow>
            <boxGeometry args={[0.45, 2.4, 0.7]} />
            <meshStandardMaterial color="#dc2626" roughness={0.5} />
          </mesh>
        </group>
      ))}

      {/* Main Overhead Arch Beam with cornice molding */}
      <mesh position={[0, archHeight, 0]} castShadow>
        <boxGeometry args={[spanWidth + 1.4, 1.65, 1.35]} />
        <meshStandardMaterial color="#dc2626" roughness={0.45} />
      </mesh>
      <mesh position={[0, archHeight + 1.0, 0]} castShadow>
        <boxGeometry args={[spanWidth + 0.4, 0.42, 1.65]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.5} />
      </mesh>
      <mesh position={[0, archHeight - 0.92, 0]}>
        <boxGeometry args={[spanWidth - 1.2, 0.22, 1.5]} />
        <meshStandardMaterial color="#fbbf24" metalness={0.55} roughness={0.3} />
      </mesh>

      {/* Central ornamental Garuda-inspired gold medallion & wings */}
      <group position={[0, archHeight + 1.95, 0]}>
        <mesh castShadow>
          <octahedronGeometry args={[1.05, 0]} />
          <meshStandardMaterial
            color="#fbbf24"
            emissive="#f59e0b"
            emissiveIntensity={0.45}
            metalness={0.75}
            roughness={0.2}
          />
        </mesh>
        <mesh position={[-1.4, -0.15, 0]} rotation={[0, 0, 0.28]}>
          <boxGeometry args={[1.8, 0.32, 0.25]} />
          <meshStandardMaterial color="#fbbf24" metalness={0.7} roughness={0.25} />
        </mesh>
        <mesh position={[1.4, -0.15, 0]} rotation={[0, 0, -0.28]}>
          <boxGeometry args={[1.8, 0.32, 0.25]} />
          <meshStandardMaterial color="#fbbf24" metalness={0.7} roughness={0.25} />
        </mesh>
      </group>

      {/* Front & Back Banner Signs */}
      <mesh position={[0, archHeight, 0.7]}>
        <planeGeometry args={[spanWidth - 3.2, 1.45]} />
        <meshStandardMaterial map={bannerTex} roughness={0.4} />
      </mesh>
      <mesh position={[0, archHeight, -0.7]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[spanWidth - 3.2, 1.45]} />
        <meshStandardMaterial map={bannerTex} roughness={0.4} />
      </mesh>

      {/* Festive Hanging Red-White Triangular Flags */}
      {flags.map((f, i) => (
        <mesh key={i} position={[f.x, archHeight - 1.35, 0]} rotation={[0, 0, Math.PI]}>
          <coneGeometry args={[0.42, 0.85, 3]} />
          <meshStandardMaterial color={f.color} roughness={0.55} />
        </mesh>
      ))}
    </group>
  );
};

interface PropPlacement {
  position: [number, number, number];
  rotationY: number;
  variant: number;
}

const WarungTent: React.FC<{ placement: PropPlacement }> = ({ placement }) => {
  const woodPbr = useMemo(() => getWoodPlanksPbr(), []);
  const tarpColors = ['#2563eb', '#f97316', '#eab308'];
  const tarpColor = tarpColors[placement.variant % tarpColors.length];

  return (
    <group position={placement.position} rotation={[0, placement.rotationY, 0]}>
      {/* Bamboo corner poles + roof ridge truss */}
      {[
        [-2.3, 1.5, -1.5],
        [2.3, 1.5, -1.5],
        [-2.3, 1.65, 1.5],
        [2.3, 1.65, 1.5],
      ].map(([x, y, z], i) => (
        <mesh key={i} position={[x, y, z]} castShadow>
          <cylinderGeometry args={[0.07, 0.085, 3.2, 7]} />
          <meshStandardMaterial color="#78350f" roughness={0.85} />
        </mesh>
      ))}
      {/* Horizontal bamboo tie beams */}
      <mesh position={[0, 3.05, 1.5]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.055, 0.055, 4.8, 6]} />
        <meshStandardMaterial color="#92400e" roughness={0.85} />
      </mesh>
      <mesh position={[0, 2.85, -1.5]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.055, 0.055, 4.8, 6]} />
        <meshStandardMaterial color="#92400e" roughness={0.85} />
      </mesh>

      {/* Slanted Colorful Tarp Roof + overhanging valance */}
      <mesh position={[0, 3.18, 0]} rotation={[0.14, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[5.3, 0.12, 4.0]} />
        <meshStandardMaterial color={tarpColor} roughness={0.65} />
      </mesh>

      {/* Back & Side Cloth Banner Skirt */}
      <mesh position={[0, 1.55, -1.55]} castShadow>
        <boxGeometry args={[4.75, 2.55, 0.07]} />
        <meshStandardMaterial color={tarpColor} roughness={0.7} />
      </mesh>
      <mesh position={[-2.35, 1.65, 0]} castShadow>
        <boxGeometry args={[0.07, 2.35, 3.05]} />
        <meshStandardMaterial color={tarpColor} roughness={0.7} />
      </mesh>

      {/* Front sign banner */}
      <mesh position={[0, 2.82, 1.62]}>
        <boxGeometry args={[4.45, 0.55, 0.08]} />
        <meshStandardMaterial color="#fef08a" roughness={0.5} />
      </mesh>

      {/* Detailed Wooden Counter + Glass Food Showcase */}
      <mesh position={[0, 0.65, -0.35]} castShadow receiveShadow>
        <boxGeometry args={[3.7, 1.1, 0.9]} />
        <meshStandardMaterial
          map={woodPbr.map}
          bumpMap={woodPbr.bumpMap}
          bumpScale={0.05}
          roughnessMap={woodPbr.roughnessMap}
          roughness={1}
        />
      </mesh>
      <mesh position={[0.9, 1.55, -0.35]} castShadow>
        <boxGeometry args={[1.45, 0.72, 0.68]} />
        <meshStandardMaterial color="#e0f2fe" roughness={0.18} metalness={0.25} transparent opacity={0.68} />
      </mesh>

      {/* Wooden dining bench & 3 stools */}
      <mesh position={[0, 0.52, 0.85]} castShadow>
        <boxGeometry args={[3.5, 0.12, 0.42]} />
        <meshStandardMaterial
          map={woodPbr.map}
          bumpMap={woodPbr.bumpMap}
          bumpScale={0.04}
          roughnessMap={woodPbr.roughnessMap}
          roughness={1}
        />
      </mesh>
      {[-1.3, 0, 1.3].map((sx, si) => (
        <mesh key={si} position={[sx, 0.25, 0.85]} castShadow>
          <cylinderGeometry args={[0.07, 0.09, 0.5, 6]} />
          <meshStandardMaterial color="#78350f" roughness={0.85} />
        </mesh>
      ))}

      {/* Hanging Lamp Shade + Warm Glowing Interior Bulb */}
      <mesh position={[0, 2.75, 0.1]}>
        <coneGeometry args={[0.38, 0.24, 8]} />
        <meshStandardMaterial color="#334155" roughness={0.5} metalness={0.5} />
      </mesh>
      <mesh position={[0, 2.55, 0.1]}>
        <sphereGeometry args={[0.2, 8, 8]} />
        <meshStandardMaterial
          color="#fef3c7"
          emissive="#fbbf24"
          emissiveIntensity={2.3}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
};

interface RukoDef {
  pos: [number, number, number];
  width: number;
  height: number;
  depth: number;
  rotY: number;
  wallColor: string;
  awningColor: string;
}

const DetailedRukoBuilding: React.FC<{ def: RukoDef }> = ({ def }) => {
  const brickPbr = useMemo(() => getBrickPbr(), []);
  const { width: w, height: h, depth: d } = def;
  const floors = Math.max(2, Math.min(4, Math.round(h / 3.8)));

  return (
    <group position={def.pos} rotation={[0, def.rotY, 0]}>
      {/* Brick masonry main structure */}
      <mesh position={[0, h * 0.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial
          color={def.wallColor}
          map={brickPbr.map}
          bumpMap={brickPbr.bumpMap}
          bumpScale={0.07}
          roughnessMap={brickPbr.roughnessMap}
          roughness={1}
        />
      </mesh>

      {/* Stepped concrete foundation plinth */}
      <mesh position={[0, 0.45, 0]} receiveShadow>
        <boxGeometry args={[w + 0.4, 0.9, d + 0.4]} />
        <meshStandardMaterial color="#64748b" roughness={0.85} />
      </mesh>

      {/* Roofline cornice molding */}
      <mesh position={[0, h + 0.18, 0]} castShadow>
        <boxGeometry args={[w + 0.7, 0.42, d + 0.7]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.6} />
      </mesh>

      {/* Ground floor shopfront awning & recessed roller-door */}
      <mesh position={[0, 2.75, d * 0.5 + 0.65]} rotation={[0.32, 0, 0]} castShadow>
        <boxGeometry args={[w * 0.88, 0.14, 1.5]} />
        <meshStandardMaterial color={def.awningColor} roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.4, d * 0.5 + 0.06]}>
        <boxGeometry args={[w * 0.65, 2.2, 0.1]} />
        <meshStandardMaterial color="#334155" roughness={0.55} metalness={0.35} />
      </mesh>

      {/* Upper floor framed windows with sills & shutters */}
      {Array.from({ length: floors - 1 }, (_, fi) => {
        const fy = 4.6 + fi * 3.4;
        if (fy > h - 1.2) return null;
        return (
          <group key={fi} position={[0, fy, d * 0.5 + 0.06]}>
            {[-w * 0.25, w * 0.25].map((wx, wi) => (
              <group key={wi} position={[wx, 0, 0]}>
                {/* Window frame */}
                <mesh>
                  <boxGeometry args={[1.55, 1.75, 0.14]} />
                  <meshStandardMaterial color="#78350f" roughness={0.8} />
                </mesh>
                {/* Warm reflective window pane */}
                <mesh position={[0, 0, 0.05]}>
                  <boxGeometry args={[1.22, 1.42, 0.08]} />
                  <meshStandardMaterial
                    color="#bae6fd"
                    emissive="#fef08a"
                    emissiveIntensity={0.28}
                    roughness={0.2}
                    metalness={0.4}
                  />
                </mesh>
                {/* Concrete sill */}
                <mesh position={[0, -0.95, 0.12]}>
                  <boxGeometry args={[1.75, 0.18, 0.3]} />
                  <meshStandardMaterial color="#e2e8f0" roughness={0.7} />
                </mesh>
              </group>
            ))}
          </group>
        );
      })}

      {/* Pitched Indonesian terracotta tiled roof + ridge cap */}
      <mesh position={[0, h + 1.55, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[Math.max(w, d) * 0.78, 2.6, 4]} />
        <meshStandardMaterial color="#b43c14" roughness={0.78} />
      </mesh>
    </group>
  );
};

const GapuraKotaWorld: React.FC<{ track: TrackRuntimeData }> = ({ track }) => {
  const { warungs, umbulMats, lampPoleMats, lampBulbMats, treeTrunkMats, treeCrownMats, buildings } =
    useMemo(() => {
      const rand = createRng('gapura_kota_v1');
      const minSafe = track.wallOffset + 3.6;

      const warungList: PropPlacement[] = [];
      const umbulList: THREE.Matrix4[] = [];
      const lampPoles: THREE.Matrix4[] = [];
      const lampBulbs: THREE.Matrix4[] = [];
      const trunks: THREE.Matrix4[] = [];
      const crowns: THREE.Matrix4[] = [];
      const bldgs: RukoDef[] = [];

      const dummy = new THREE.Object3D();
      const wallTints = ['#f5e6d8', '#fde6cc', '#f8d8c8', '#e5e7eb', '#fef3c7'];
      const awningColors = ['#dc2626', '#0284c7', '#16a34a', '#d97706'];

      for (let i = 0; i < track.samples.length; i += 4) {
        const s = track.samples[i];
        const yaw = Math.atan2(s.tangent.x, s.tangent.z);

        // Umbul-umbul banners every 8 samples
        if (i % 8 === 0) {
          for (const side of [-1, 1] as const) {
            const lat = track.wallOffset + 3.8;
            const p = s.point.clone().addScaledVector(s.right, side * lat);
            if (isClearOfTrack(track, p.x, p.z, minSafe)) {
              dummy.position.set(p.x, Math.max(-0.3, p.y - 0.1), p.z);
              dummy.rotation.set(0, yaw + (side === 1 ? -0.3 : 0.3), side * 0.08);
              dummy.scale.set(1, 1, 1);
              dummy.updateMatrix();
              umbulList.push(dummy.matrix.clone());
            }
          }
        }

        // Street lamps every 12 samples
        if (i % 12 === 4) {
          const side = (i / 12) % 2 === 0 ? 1 : -1;
          const lat = track.wallOffset + 3.7;
          const p = s.point.clone().addScaledVector(s.right, side * lat);
          if (isClearOfTrack(track, p.x, p.z, minSafe)) {
            dummy.position.set(p.x, p.y + 3.2, p.z);
            dummy.rotation.set(0, yaw, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            lampPoles.push(dummy.matrix.clone());

            const bulbPos = p.clone().addScaledVector(s.right, -side * 0.9);
            dummy.position.set(bulbPos.x, p.y + 6.3, bulbPos.z);
            dummy.updateMatrix();
            lampBulbs.push(dummy.matrix.clone());
          }
        }

        // Warung Pecel Lele tents at scenic spots
        if (i % 20 === 6 && i > 10 && i < track.samples.length - 10) {
          const side = rand() > 0.5 ? 1 : -1;
          const lat = track.wallOffset + 7.2 + rand() * 3.0;
          const p = s.point.clone().addScaledVector(s.right, side * lat);
          if (isClearOfTrack(track, p.x, p.z, track.wallOffset + 5.0)) {
            warungList.push({
              position: [p.x, Math.max(-0.35, p.y - 0.15), p.z],
              rotationY: yaw + (side === 1 ? -Math.PI / 2 : Math.PI / 2),
              variant: Math.floor(rand() * 3),
            });
          }
        }

        // Tropical trees & detailed Ruko buildings
        for (const side of [-1, 1] as const) {
          if (rand() < 0.65) {
            const lat = track.wallOffset + 8.5 + rand() * 24;
            const p = s.point.clone().addScaledVector(s.right, side * lat);
            if (isClearOfTrack(track, p.x, p.z, track.wallOffset + 6.5)) {
              const sc = 0.85 + rand() * 0.7;
              const baseY = Math.max(-0.35, p.y - 0.3);
              dummy.position.set(p.x, baseY + 2.2 * sc, p.z);
              dummy.rotation.set(0, rand() * Math.PI * 2, 0);
              dummy.scale.set(sc, sc, sc);
              dummy.updateMatrix();
              trunks.push(dummy.matrix.clone());

              dummy.position.set(p.x, baseY + 5.0 * sc, p.z);
              dummy.scale.set(sc * 1.15, sc * 0.95, sc * 1.15);
              dummy.updateMatrix();
              crowns.push(dummy.matrix.clone());
            }
          }

          if (i % 16 === 0 && rand() < 0.75) {
            const lat = track.wallOffset + 16 + rand() * 26;
            const p = s.point.clone().addScaledVector(s.right, side * lat);
            if (isClearOfTrack(track, p.x, p.z, track.wallOffset + 12)) {
              const width = 6.5 + rand() * 5.5;
              const height = 7.5 + rand() * 9.5;
              const depth = 6.5 + rand() * 5.5;
              bldgs.push({
                pos: [p.x, -0.4, p.z],
                width,
                height,
                depth,
                rotY: yaw + (side === 1 ? -Math.PI / 2 : Math.PI / 2),
                wallColor: wallTints[Math.floor(rand() * wallTints.length)],
                awningColor: awningColors[Math.floor(rand() * awningColors.length)],
              });
            }
          }
        }
      }

      return {
        warungs: warungList,
        umbulMats: umbulList,
        lampPoleMats: lampPoles,
        lampBulbMats: lampBulbs,
        treeTrunkMats: trunks,
        treeCrownMats: crowns,
        buildings: bldgs,
      };
    }, [track]);

  const umbulRef = useRef<THREE.InstancedMesh>(null);
  const poleRef = useRef<THREE.InstancedMesh>(null);
  const bulbRef = useRef<THREE.InstancedMesh>(null);
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const crownRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const apply = (ref: React.RefObject<THREE.InstancedMesh>, mats: THREE.Matrix4[]) => {
      if (!ref.current) return;
      mats.forEach((m, i) => ref.current!.setMatrixAt(i, m));
      ref.current.instanceMatrix.needsUpdate = true;
    };
    apply(umbulRef, umbulMats);
    apply(poleRef, lampPoleMats);
    apply(bulbRef, lampBulbMats);
    apply(trunkRef, treeTrunkMats);
    apply(crownRef, treeCrownMats);
  }, [umbulMats, lampPoleMats, lampBulbMats, treeTrunkMats, treeCrownMats]);

  return (
    <group name="gapura-kota-props">
      <Gapura17Arch track={track} t={0} title="DIRGAHAYU RI" subtitle="START • FINISH" />
      <Gapura17Arch track={track} t={0.5} title="NUSANTARA KART" subtitle="MERDEKA!" />

      {warungs.map((w, idx) => (
        <WarungTent key={idx} placement={w} />
      ))}

      {umbulMats.length > 0 && (
        <instancedMesh ref={umbulRef} args={[undefined, undefined, umbulMats.length]} castShadow>
          <coneGeometry args={[0.55, 6.2, 4]} />
          <meshStandardMaterial color="#ef4444" roughness={0.55} />
        </instancedMesh>
      )}

      {lampPoleMats.length > 0 && (
        <instancedMesh ref={poleRef} args={[undefined, undefined, lampPoleMats.length]} castShadow>
          <cylinderGeometry args={[0.1, 0.14, 6.5, 6]} />
          <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.4} />
        </instancedMesh>
      )}

      {lampBulbMats.length > 0 && (
        <instancedMesh ref={bulbRef} args={[undefined, undefined, lampBulbMats.length]}>
          <sphereGeometry args={[0.35, 8, 8]} />
          <meshStandardMaterial
            color="#fef3c7"
            emissive="#fbbf24"
            emissiveIntensity={2.0}
            toneMapped={false}
          />
        </instancedMesh>
      )}

      {treeTrunkMats.length > 0 && (
        <instancedMesh ref={trunkRef} args={[undefined, undefined, treeTrunkMats.length]} castShadow>
          <cylinderGeometry args={[0.28, 0.42, 4.4, 6]} />
          <meshStandardMaterial color="#78350f" roughness={0.9} />
        </instancedMesh>
      )}
      {treeCrownMats.length > 0 && (
        <instancedMesh ref={crownRef} args={[undefined, undefined, treeCrownMats.length]} castShadow>
          <dodecahedronGeometry args={[2.3, 0]} />
          <meshStandardMaterial color="#16a34a" roughness={0.85} />
        </instancedMesh>
      )}

      {buildings.map((b, idx) => (
        <DetailedRukoBuilding key={idx} def={b} />
      ))}
    </group>
  );
};

/* ============================================================================
 * 2. PANTAI DEWATA PROPS (Carved Stone Candi Bentar, Palms, Bale Bengong, Jukung)
 * ============================================================================ */

const CandiBentarGate: React.FC<{
  track: TrackRuntimeData;
  t: number;
  withBanner?: boolean;
}> = ({ track, t, withBanner = false }) => {
  const frame = useMemo(() => getSplineFrame(track, t), [track, t]);
  const stonePbr = useMemo(() => getBaliStonePbr(), []);
  const woodPbr = useMemo(() => getWoodPlanksPbr(), []);
  const bannerTex = useMemo(
    () =>
      withBanner
        ? createBannerTexture('PANTAI DEWATA', 'BALI • START', '#0284c7', '#fbbf24', '#ffffff')
        : null,
    [withBanner]
  );

  useEffect(() => () => bannerTex?.dispose(), [bannerTex]);

  const offset = track.wallOffset + 2.8;

  const tiers = [
    { y: 1.0, w: 3.5, h: 2.0, d: 3.5 },
    { y: 2.8, w: 2.9, h: 1.55, d: 2.9 },
    { y: 4.3, w: 2.35, h: 1.4, d: 2.35 },
    { y: 5.65, w: 1.9, h: 1.35, d: 1.9 },
    { y: 6.9, w: 1.45, h: 1.2, d: 1.45 },
    { y: 8.0, w: 1.0, h: 1.0, d: 1.0 },
  ];

  return (
    <group position={[frame.point.x, frame.point.y, frame.point.z]} rotation={[0, frame.yaw, 0]}>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * offset, 0, 0]}>
          {tiers.map((tier, idx) => (
            <group key={idx} position={[side * (tier.w - 3.5) * -0.22, tier.y, 0]}>
              <mesh castShadow receiveShadow>
                <boxGeometry args={[tier.w, tier.h, tier.d]} />
                <meshStandardMaterial
                  map={stonePbr.map}
                  bumpMap={stonePbr.bumpMap}
                  bumpScale={0.08}
                  roughnessMap={stonePbr.roughnessMap}
                  roughness={1}
                />
              </mesh>
              {/* Overhanging carved cornice lip per tier */}
              <mesh position={[0, tier.h * 0.5 + 0.08, 0]} castShadow>
                <boxGeometry args={[tier.w + 0.34, 0.18, tier.d + 0.34]} />
                <meshStandardMaterial
                  color="#78716c"
                  map={stonePbr.map}
                  bumpMap={stonePbr.bumpMap}
                  bumpScale={0.06}
                  roughnessMap={stonePbr.roughnessMap}
                  roughness={1}
                />
              </mesh>
              {/* Corner lotus finials (padma) on lower tiers */}
              {idx < 3 &&
                [
                  [-1, -1],
                  [1, -1],
                  [-1, 1],
                  [1, 1],
                ].map(([cx, cz], ci) => (
                  <mesh
                    key={ci}
                    position={[cx * (tier.w * 0.5 + 0.05), tier.h * 0.5 + 0.35, cz * (tier.d * 0.5 + 0.05)]}
                    castShadow
                  >
                    <coneGeometry args={[0.18, 0.48, 4]} />
                    <meshStandardMaterial color="#a8a29e" roughness={0.8} />
                  </mesh>
                ))}
            </group>
          ))}

          {/* Top gilded Balinese crown spire */}
          <mesh position={[side * 0.65, 9.15, 0]} castShadow>
            <coneGeometry args={[0.52, 1.35, 6]} />
            <meshStandardMaterial color="#d97706" metalness={0.65} roughness={0.28} />
          </mesh>

          {/* Gold ornamental relief band */}
          <mesh position={[0, 2.05, 0]}>
            <boxGeometry args={[3.72, 0.24, 3.72]} />
            <meshStandardMaterial color="#f59e0b" metalness={0.65} roughness={0.28} />
          </mesh>
        </group>
      ))}

      {withBanner && bannerTex && (
        <group position={[0, 8.2, 0]}>
          <mesh castShadow>
            <boxGeometry args={[offset * 2 - 1.4, 1.35, 0.38]} />
            <meshStandardMaterial
              map={woodPbr.map}
              bumpMap={woodPbr.bumpMap}
              bumpScale={0.05}
              roughnessMap={woodPbr.roughnessMap}
              roughness={1}
            />
          </mesh>
          <mesh position={[0, 0, 0.22]}>
            <planeGeometry args={[offset * 2 - 2.4, 1.2]} />
            <meshStandardMaterial map={bannerTex} roughness={0.45} />
          </mesh>
          <mesh position={[0, 0, -0.22]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[offset * 2 - 2.4, 1.2]} />
            <meshStandardMaterial map={bannerTex} roughness={0.45} />
          </mesh>
        </group>
      )}
    </group>
  );
};

const PalmTree: React.FC<{ position: [number, number, number]; rotY: number; scale: number }> = ({
  position,
  rotY,
  scale,
}) => (
  <group position={position} rotation={[0, rotY, 0]} scale={scale}>
    <mesh position={[0, 1.5, 0]} rotation={[0.08, 0, 0]} castShadow>
      <cylinderGeometry args={[0.26, 0.38, 3.2, 7]} />
      <meshStandardMaterial color="#92400e" roughness={0.9} />
    </mesh>
    <mesh position={[0, 4.3, 0.35]} rotation={[0.16, 0, 0]} castShadow>
      <cylinderGeometry args={[0.2, 0.26, 3.0, 7]} />
      <meshStandardMaterial color="#78350f" roughness={0.9} />
    </mesh>
    <mesh position={[0, 6.8, 0.95]} rotation={[0.24, 0, 0]} castShadow>
      <cylinderGeometry args={[0.15, 0.2, 2.5, 7]} />
      <meshStandardMaterial color="#78350f" roughness={0.9} />
    </mesh>

    <group position={[0, 8.0, 1.3]}>
      {[0, 1, 2].map((c) => (
        <mesh
          key={c}
          position={[Math.cos(c * 2.1) * 0.32, -0.2, Math.sin(c * 2.1) * 0.32]}
          castShadow
        >
          <sphereGeometry args={[0.24, 7, 7]} />
          <meshStandardMaterial color="#5c2d0c" roughness={0.85} />
        </mesh>
      ))}

      {[0, 1, 2, 3, 4, 5].map((f) => {
        const angle = (f / 6) * Math.PI * 2;
        return (
          <group key={f} rotation={[0, angle, 0]}>
            <mesh position={[0, 0.15, 1.7]} rotation={[0.42, 0, 0]} castShadow>
              <boxGeometry args={[0.95, 0.1, 3.4]} />
              <meshStandardMaterial color="#16a34a" roughness={0.7} />
            </mesh>
          </group>
        );
      })}
    </group>
  </group>
);

const BaleBengong: React.FC<{ placement: PropPlacement }> = ({ placement }) => {
  const stonePbr = useMemo(() => getBaliStonePbr(), []);
  const woodPbr = useMemo(() => getWoodPlanksPbr(), []);

  return (
    <group position={placement.position} rotation={[0, placement.rotationY, 0]}>
      {/* Stepped carved stone plinth */}
      <mesh position={[0, 0.32, 0]} castShadow receiveShadow>
        <boxGeometry args={[4.8, 0.65, 4.8]} />
        <meshStandardMaterial
          map={stonePbr.map}
          bumpMap={stonePbr.bumpMap}
          bumpScale={0.07}
          roughnessMap={stonePbr.roughnessMap}
          roughness={1}
        />
      </mesh>
      {/* Wooden raised deck platform */}
      <mesh position={[0, 0.85, 0]} castShadow receiveShadow>
        <boxGeometry args={[4.2, 0.42, 4.2]} />
        <meshStandardMaterial
          map={woodPbr.map}
          bumpMap={woodPbr.bumpMap}
          bumpScale={0.05}
          roughnessMap={woodPbr.roughnessMap}
          roughness={1}
        />
      </mesh>

      {/* 4 turned teak pillars with decorative capitals */}
      {[
        [-1.7, 2.35, -1.7],
        [1.7, 2.35, -1.7],
        [-1.7, 2.35, 1.7],
        [1.7, 2.35, 1.7],
      ].map(([x, y, z], i) => (
        <group key={i} position={[x, y, z]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.13, 0.16, 2.65, 8]} />
            <meshStandardMaterial
              map={woodPbr.map}
              bumpMap={woodPbr.bumpMap}
              bumpScale={0.04}
              roughnessMap={woodPbr.roughnessMap}
              roughness={1}
            />
          </mesh>
          <mesh position={[0, 1.32, 0]}>
            <boxGeometry args={[0.42, 0.2, 0.42]} />
            <meshStandardMaterial color="#b45309" roughness={0.6} />
          </mesh>
        </group>
      ))}

      {/* Wooden balustrade rails on 3 sides */}
      <mesh position={[0, 1.62, -1.7]}>
        <boxGeometry args={[3.4, 0.14, 0.14]} />
        <meshStandardMaterial color="#78350f" roughness={0.8} />
      </mesh>
      <mesh position={[-1.7, 1.62, 0]}>
        <boxGeometry args={[0.14, 0.14, 3.4]} />
        <meshStandardMaterial color="#78350f" roughness={0.8} />
      </mesh>
      <mesh position={[1.7, 1.62, 0]}>
        <boxGeometry args={[0.14, 0.14, 3.4]} />
        <meshStandardMaterial color="#78350f" roughness={0.8} />
      </mesh>

      {/* Two-tier Pyramid Alang-alang Thatched Roof + Terracotta Crown */}
      <mesh position={[0, 4.35, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[4.15, 1.65, 4]} />
        <meshStandardMaterial color="#a16207" roughness={0.95} />
      </mesh>
      <mesh position={[0, 5.45, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[2.5, 1.55, 4]} />
        <meshStandardMaterial color="#854d0e" roughness={0.95} />
      </mesh>
      <mesh position={[0, 6.35, 0]} castShadow>
        <sphereGeometry args={[0.26, 8, 8]} />
        <meshStandardMaterial color="#d97706" metalness={0.5} roughness={0.35} />
      </mesh>
    </group>
  );
};

const Sailboat: React.FC<{ position: [number, number, number]; rotY: number; phase: number }> = ({
  position,
  rotY,
  phase,
}) => {
  const ref = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime() + phase;
    ref.current.position.y = position[1] + Math.sin(t * 1.4) * 0.22;
    ref.current.rotation.z = Math.sin(t * 1.1) * 0.06;
  });

  return (
    <group ref={ref} position={position} rotation={[0, rotY, 0]}>
      <mesh castShadow>
        <boxGeometry args={[1.6, 0.85, 5.2]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.1, 0]}>
        <boxGeometry args={[5.0, 0.12, 0.18]} />
        <meshStandardMaterial color="#92400e" roughness={0.85} />
      </mesh>
      <mesh position={[0, 3.2, 0]}>
        <cylinderGeometry args={[0.07, 0.09, 6.2, 6]} />
        <meshStandardMaterial color="#78350f" roughness={0.8} />
      </mesh>
      <mesh position={[0, 3.5, 0.8]} rotation={[0, Math.PI / 2, 0]}>
        <coneGeometry args={[2.2, 4.8, 3]} />
        <meshStandardMaterial color="#f97316" roughness={0.6} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
};

const PantaiDewataWorld: React.FC<{ track: TrackRuntimeData }> = ({ track }) => {
  const { palms, bales, umbrellas, boats } = useMemo(() => {
    const rand = createRng('pantai_dewata_v1');
    const minSafe = track.wallOffset + 3.8;

    const palmList: Array<{ pos: [number, number, number]; rotY: number; scale: number }> = [];
    const baleList: PropPlacement[] = [];
    const umbrellaList: Array<{ pos: [number, number, number]; color: string }> = [];
    const boatList: Array<{ pos: [number, number, number]; rotY: number; phase: number }> = [];

    const umbColors = ['#ef4444', '#0ea5e9', '#f59e0b', '#ec4899'];

    for (let i = 0; i < track.samples.length; i += 4) {
      const s = track.samples[i];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);

      for (const side of [-1, 1] as const) {
        if (rand() < 0.58) {
          const lat = track.wallOffset + 5.2 + rand() * 18;
          const p = s.point.clone().addScaledVector(s.right, side * lat);
          if (isClearOfTrack(track, p.x, p.z, minSafe + 1.0)) {
            palmList.push({
              pos: [p.x, Math.max(-0.5, p.y - 0.3), p.z],
              rotY: rand() * Math.PI * 2,
              scale: 0.85 + rand() * 0.55,
            });
          }
        }
      }

      if (i % 24 === 8) {
        const side = (i / 24) % 2 === 0 ? 1 : -1;
        const lat = track.wallOffset + 8.5 + rand() * 4;
        const p = s.point.clone().addScaledVector(s.right, side * lat);
        if (isClearOfTrack(track, p.x, p.z, track.wallOffset + 6.0)) {
          baleList.push({
            position: [p.x, Math.max(-0.45, p.y - 0.25), p.z],
            rotationY: yaw + Math.PI * 0.5,
            variant: 0,
          });
        }
      }

      if (i % 14 === 2) {
        const side = rand() > 0.5 ? 1 : -1;
        const lat = track.wallOffset + 5.5 + rand() * 10;
        const p = s.point.clone().addScaledVector(s.right, side * lat);
        if (isClearOfTrack(track, p.x, p.z, minSafe + 0.8)) {
          umbrellaList.push({
            pos: [p.x, Math.max(-0.45, p.y - 0.25), p.z],
            color: umbColors[Math.floor(rand() * umbColors.length)],
          });
        }
      }
    }

    const cx = (track.bounds.minX + track.bounds.maxX) * 0.5;
    const cz = (track.bounds.minZ + track.bounds.maxZ) * 0.5;
    for (let b = 0; b < 10; b++) {
      const ang = (b / 10) * Math.PI * 2 + 0.25;
      const radius = 215 + rand() * 75;
      const bx = cx + Math.cos(ang) * radius;
      const bz = cz + Math.sin(ang) * radius;
      if (isClearOfTrack(track, bx, bz, 65)) {
        boatList.push({
          pos: [bx, -1.25, bz],
          rotY: rand() * Math.PI * 2,
          phase: rand() * Math.PI * 2,
        });
      }
    }

    return { palms: palmList, bales: baleList, umbrellas: umbrellaList, boats: boatList };
  }, [track]);

  return (
    <group name="pantai-dewata-props">
      <CandiBentarGate track={track} t={0} withBanner />
      <CandiBentarGate track={track} t={0.35} />
      <CandiBentarGate track={track} t={0.68} />

      {palms.map((p, idx) => (
        <PalmTree key={idx} position={p.pos} rotY={p.rotY} scale={p.scale} />
      ))}

      {bales.map((b, idx) => (
        <BaleBengong key={idx} placement={b} />
      ))}

      {umbrellas.map((u, idx) => (
        <group key={idx} position={u.pos}>
          <mesh position={[0, 1.35, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.06, 2.7, 6]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.6} />
          </mesh>
          <mesh position={[0, 2.55, 0]} castShadow>
            <coneGeometry args={[2.1, 0.85, 8]} />
            <meshStandardMaterial color={u.color} roughness={0.65} />
          </mesh>
        </group>
      ))}

      {boats.map((b, idx) => (
        <Sailboat key={idx} position={b.pos} rotY={b.rotY} phase={b.phase} />
      ))}
    </group>
  );
};

/* ============================================================================
 * 3. PUNCAK TEH PROPS (Detailed Timber Arch, Tea Bushes, Pines, Stone Cliffs)
 * ============================================================================ */

const GapuraPuncakArch: React.FC<{ track: TrackRuntimeData; t: number }> = ({ track, t }) => {
  const frame = useMemo(() => getSplineFrame(track, t), [track, t]);
  const stonePbr = useMemo(() => getBaliStonePbr(), []);
  const woodPbr = useMemo(() => getWoodPlanksPbr(), []);
  const bannerTex = useMemo(
    () => createBannerTexture('PUNCAK KEBUN TEH', 'START • FINISH', '#14532d', '#78350f', '#fef08a'),
    []
  );

  useEffect(() => () => bannerTex.dispose(), [bannerTex]);

  const pillarOffset = track.wallOffset + 2.6;
  const spanWidth = pillarOffset * 2;

  return (
    <group position={[frame.point.x, frame.point.y, frame.point.z]} rotation={[0, frame.yaw, 0]}>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * pillarOffset, 0, 0]}>
          {/* Stepped stone pedestal */}
          <mesh position={[0, 0.9, 0]} castShadow receiveShadow>
            <boxGeometry args={[2.4, 1.8, 2.4]} />
            <meshStandardMaterial
              map={stonePbr.map}
              bumpMap={stonePbr.bumpMap}
              bumpScale={0.07}
              roughnessMap={stonePbr.roughnessMap}
              roughness={1}
            />
          </mesh>
          {/* Main teak timber column */}
          <mesh position={[0, 4.9, 0]} castShadow>
            <cylinderGeometry args={[0.48, 0.58, 6.8, 8]} />
            <meshStandardMaterial
              map={woodPbr.map}
              bumpMap={woodPbr.bumpMap}
              bumpScale={0.05}
              roughnessMap={woodPbr.roughnessMap}
              roughness={1}
            />
          </mesh>
          {/* Diagonal timber knee-brace */}
          <mesh position={[-side * 1.4, 7.1, 0]} rotation={[0, 0, side * 0.65]} castShadow>
            <boxGeometry args={[0.35, 2.3, 0.45]} />
            <meshStandardMaterial color="#5c2d0c" roughness={0.85} />
          </mesh>
          {/* Warm hanging mountain lantern */}
          <mesh position={[-side * 1.15, 6.35, 0]}>
            <boxGeometry args={[0.55, 0.75, 0.55]} />
            <meshStandardMaterial
              color="#fef3c7"
              emissive="#f59e0b"
              emissiveIntensity={2.1}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      {/* Timber Crossbeam & Pitched Gabled Eaves */}
      <mesh position={[0, 8.2, 0]} castShadow>
        <boxGeometry args={[spanWidth + 1.8, 1.35, 1.25]} />
        <meshStandardMaterial
          map={woodPbr.map}
          bumpMap={woodPbr.bumpMap}
          bumpScale={0.05}
          roughnessMap={woodPbr.roughnessMap}
          roughness={1}
        />
      </mesh>
      {/* Sloped front & back roof eaves */}
      <mesh position={[0, 9.45, 0.95]} rotation={[0.42, 0, 0]} castShadow>
        <boxGeometry args={[spanWidth + 2.8, 0.28, 2.2]} />
        <meshStandardMaterial color="#14532d" roughness={0.82} />
      </mesh>
      <mesh position={[0, 9.45, -0.95]} rotation={[-0.42, 0, 0]} castShadow>
        <boxGeometry args={[spanWidth + 2.8, 0.28, 2.2]} />
        <meshStandardMaterial color="#14532d" roughness={0.82} />
      </mesh>
      {/* Ridge beam cap */}
      <mesh position={[0, 9.98, 0]} castShadow>
        <boxGeometry args={[spanWidth + 3.0, 0.34, 0.45]} />
        <meshStandardMaterial color="#78350f" roughness={0.8} />
      </mesh>

      <mesh position={[0, 8.2, 0.66]}>
        <planeGeometry args={[spanWidth - 3.6, 1.2]} />
        <meshStandardMaterial map={bannerTex} roughness={0.5} />
      </mesh>
      <mesh position={[0, 8.2, -0.66]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[spanWidth - 3.6, 1.2]} />
        <meshStandardMaterial map={bannerTex} roughness={0.5} />
      </mesh>
    </group>
  );
};

const PuncakTehWorld: React.FC<{ track: TrackRuntimeData }> = ({ track }) => {
  const stonePbr = useMemo(() => getBaliStonePbr(), []);

  const {
    teaBushMats,
    pineTrunkMats,
    pineTopMats,
    rockMats,
    lanternPostMats,
    lanternGlowMats,
    gazebos,
  } = useMemo(() => {
    const rand = createRng('puncak_teh_v1');
    const minSafe = track.wallOffset + 3.6;

    const bushes: THREE.Matrix4[] = [];
    const pTrunks: THREE.Matrix4[] = [];
    const pTops: THREE.Matrix4[] = [];
    const rocks: THREE.Matrix4[] = [];
    const lPosts: THREE.Matrix4[] = [];
    const lGlows: THREE.Matrix4[] = [];
    const gazeboList: PropPlacement[] = [];

    const dummy = new THREE.Object3D();

    for (let i = 0; i < track.samples.length; i += 3) {
      const s = track.samples[i];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);

      for (const side of [-1, 1] as const) {
        for (let row = 0; row < 3; row++) {
          const lat = track.wallOffset + 4.8 + row * 4.4 + (rand() - 0.5) * 0.8;
          const p = s.point.clone().addScaledVector(s.right, side * lat);
          if (isClearOfTrack(track, p.x, p.z, minSafe + 0.5)) {
            const sx = 1.6 + rand() * 0.7;
            const sy = 0.85 + rand() * 0.35;
            const sz = 2.4 + rand() * 0.9;
            dummy.position.set(p.x, p.y - 0.25 + row * 0.45, p.z);
            dummy.rotation.set(0, yaw, 0);
            dummy.scale.set(sx, sy, sz);
            dummy.updateMatrix();
            bushes.push(dummy.matrix.clone());
          }
        }

        if (i % 6 === 0 && rand() < 0.75) {
          const lat = track.wallOffset + 15 + rand() * 24;
          const p = s.point.clone().addScaledVector(s.right, side * lat);
          if (isClearOfTrack(track, p.x, p.z, track.wallOffset + 10)) {
            const sc = 0.9 + rand() * 0.8;
            const baseY = p.y - 0.5;
            dummy.position.set(p.x, baseY + 2.2 * sc, p.z);
            dummy.rotation.set(0, rand() * Math.PI * 2, 0);
            dummy.scale.set(sc, sc, sc);
            dummy.updateMatrix();
            pTrunks.push(dummy.matrix.clone());

            dummy.position.set(p.x, baseY + 6.4 * sc, p.z);
            dummy.scale.set(sc, sc * 1.2, sc);
            dummy.updateMatrix();
            pTops.push(dummy.matrix.clone());
          }
        }

        if (i % 15 === 0 && rand() < 0.65) {
          const lat = track.wallOffset + 10 + rand() * 14;
          const p = s.point.clone().addScaledVector(s.right, side * lat);
          if (isClearOfTrack(track, p.x, p.z, track.wallOffset + 6.5)) {
            const sx = 2.0 + rand() * 2.5;
            const sy = 1.6 + rand() * 2.8;
            const sz = 2.0 + rand() * 2.5;
            dummy.position.set(p.x, p.y + sy * 0.35 - 0.5, p.z);
            dummy.rotation.set(rand(), rand(), rand());
            dummy.scale.set(sx, sy, sz);
            dummy.updateMatrix();
            rocks.push(dummy.matrix.clone());
          }
        }
      }

      if (i % 9 === 0) {
        const side = (i / 9) % 2 === 0 ? 1 : -1;
        const lat = track.wallOffset + 3.8;
        const p = s.point.clone().addScaledVector(s.right, side * lat);
        if (isClearOfTrack(track, p.x, p.z, minSafe)) {
          dummy.position.set(p.x, p.y + 1.8, p.z);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          lPosts.push(dummy.matrix.clone());

          dummy.position.set(p.x, p.y + 3.65, p.z);
          dummy.updateMatrix();
          lGlows.push(dummy.matrix.clone());
        }
      }

      if (i % 33 === 12) {
        const side = (i / 33) % 2 === 0 ? 1 : -1;
        const lat = track.wallOffset + 9.5;
        const p = s.point.clone().addScaledVector(s.right, side * lat);
        if (isClearOfTrack(track, p.x, p.z, track.wallOffset + 6.8)) {
          gazeboList.push({
            position: [p.x, p.y - 0.15, p.z],
            rotationY: yaw + Math.PI * 0.5,
            variant: 0,
          });
        }
      }
    }

    return {
      teaBushMats: bushes,
      pineTrunkMats: pTrunks,
      pineTopMats: pTops,
      rockMats: rocks,
      lanternPostMats: lPosts,
      lanternGlowMats: lGlows,
      gazebos: gazeboList,
    };
  }, [track]);

  const bushRef = useRef<THREE.InstancedMesh>(null);
  const pineTrunkRef = useRef<THREE.InstancedMesh>(null);
  const pineTopRef = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);
  const lanternPostRef = useRef<THREE.InstancedMesh>(null);
  const lanternGlowRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const apply = (ref: React.RefObject<THREE.InstancedMesh>, mats: THREE.Matrix4[]) => {
      if (!ref.current) return;
      mats.forEach((m, i) => ref.current!.setMatrixAt(i, m));
      ref.current.instanceMatrix.needsUpdate = true;
    };
    apply(bushRef, teaBushMats);
    apply(pineTrunkRef, pineTrunkMats);
    apply(pineTopRef, pineTopMats);
    apply(rockRef, rockMats);
    apply(lanternPostRef, lanternPostMats);
    apply(lanternGlowRef, lanternGlowMats);
  }, [teaBushMats, pineTrunkMats, pineTopMats, rockMats, lanternPostMats, lanternGlowMats]);

  return (
    <group name="puncak-teh-props">
      <GapuraPuncakArch track={track} t={0} />

      {teaBushMats.length > 0 && (
        <instancedMesh
          ref={bushRef}
          args={[undefined, undefined, teaBushMats.length]}
          castShadow
          receiveShadow
        >
          <sphereGeometry args={[1, 8, 6]} />
          <meshStandardMaterial color="#22c55e" roughness={0.85} />
        </instancedMesh>
      )}

      {pineTrunkMats.length > 0 && (
        <instancedMesh
          ref={pineTrunkRef}
          args={[undefined, undefined, pineTrunkMats.length]}
          castShadow
        >
          <cylinderGeometry args={[0.25, 0.38, 4.4, 6]} />
          <meshStandardMaterial color="#5c2d0c" roughness={0.9} />
        </instancedMesh>
      )}
      {pineTopMats.length > 0 && (
        <instancedMesh
          ref={pineTopRef}
          args={[undefined, undefined, pineTopMats.length]}
          castShadow
        >
          <coneGeometry args={[2.3, 6.8, 7]} />
          <meshStandardMaterial color="#14532d" roughness={0.85} />
        </instancedMesh>
      )}

      {/* Stone Cliff Boulders with Volcanic Stone PBR */}
      {rockMats.length > 0 && (
        <instancedMesh
          ref={rockRef}
          args={[undefined, undefined, rockMats.length]}
          castShadow
          receiveShadow
        >
          <dodecahedronGeometry args={[1, 1]} />
          <meshStandardMaterial
            color="#94a3b8"
            map={stonePbr.map}
            bumpMap={stonePbr.bumpMap}
            bumpScale={0.09}
            roughnessMap={stonePbr.roughnessMap}
            roughness={1}
          />
        </instancedMesh>
      )}

      {lanternPostMats.length > 0 && (
        <instancedMesh
          ref={lanternPostRef}
          args={[undefined, undefined, lanternPostMats.length]}
          castShadow
        >
          <cylinderGeometry args={[0.1, 0.14, 3.6, 6]} />
          <meshStandardMaterial color="#5c2d0c" roughness={0.85} />
        </instancedMesh>
      )}
      {lanternGlowMats.length > 0 && (
        <instancedMesh ref={lanternGlowRef} args={[undefined, undefined, lanternGlowMats.length]}>
          <boxGeometry args={[0.45, 0.55, 0.45]} />
          <meshStandardMaterial
            color="#fef3c7"
            emissive="#fbbf24"
            emissiveIntensity={2.2}
            toneMapped={false}
          />
        </instancedMesh>
      )}

      {gazebos.map((g, idx) => (
        <BaleBengong key={idx} placement={g} />
      ))}
    </group>
  );
};

export const IndonesianProps: React.FC<{ trackId: TrackId }> = ({ trackId }) => {
  const track = useMemo(() => getTrackData(trackId), [trackId]);

  if (trackId === 'gapura_kota') return <GapuraKotaWorld track={track} />;
  if (trackId === 'pantai_dewata') return <PantaiDewataWorld track={track} />;
  return <PuncakTehWorld track={track} />;
};

export default IndonesianProps;
