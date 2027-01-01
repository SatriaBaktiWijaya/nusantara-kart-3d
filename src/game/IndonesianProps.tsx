import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { TrackId } from '../types/game';
import { getTrackData, TrackRuntimeData } from '../tracks/trackMath';
import { getBaliStonePbr, getBrickPbr, getWoodPlanksPbr } from './pbrTextures';

/* ============================================================================
 * SHARED WIND SWAY SHADER & PROCEDURAL GEOMETRY UTILITIES
 * ============================================================================ */

const SHARED_WIND_UNIFORMS = {
  uTime: { value: 0 },
};

const WindClockDriver: React.FC = () => {
  useFrame(({ clock }) => {
    SHARED_WIND_UNIFORMS.uTime.value = clock.getElapsedTime();
  });
  return null;
};

interface WindSwayOptions {
  amp: number;
  speed: number;
  minY: number;
  height: number;
  radial?: boolean;
  cacheKey: string;
}

function attachWindSway(material: THREE.MeshStandardMaterial, opts: WindSwayOptions) {
  material.customProgramCacheKey = () => `wind_sway_${opts.cacheKey}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = SHARED_WIND_UNIFORMS.uTime;
    shader.uniforms.uWindAmp = { value: opts.amp };
    shader.uniforms.uWindSpeed = { value: opts.speed };
    shader.uniforms.uWindMinY = { value: opts.minY };
    shader.uniforms.uWindHeight = { value: opts.height };

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;
      uniform float uWindAmp;
      uniform float uWindSpeed;
      uniform float uWindMinY;
      uniform float uWindHeight;`
    );

    const swayBlock = opts.radial
      ? `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 windWorldPos = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #else
          vec4 windWorldPos = modelMatrix * vec4(transformed, 1.0);
        #endif
        float windFactor = smoothstep(uWindMinY, uWindMinY + uWindHeight, length(position.xz));
        float phase = windWorldPos.x * 0.065 + windWorldPos.z * 0.065 + uTime * uWindSpeed;
        float gust = sin(phase) + 0.35 * sin(phase * 2.17 + 1.1);
        transformed.y += gust * uWindAmp * windFactor;
        transformed.x += cos(phase * 0.85 + 0.5) * (uWindAmp * 0.55) * windFactor;`
      : `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 windWorldPos = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #else
          vec4 windWorldPos = modelMatrix * vec4(transformed, 1.0);
        #endif
        float windFactor = smoothstep(uWindMinY, uWindMinY + uWindHeight, position.y);
        float phase = windWorldPos.x * 0.07 + windWorldPos.z * 0.07 + uTime * uWindSpeed;
        float swayX = sin(phase) * uWindAmp + sin(phase * 2.13 + 1.3) * (uWindAmp * 0.32);
        float swayZ = cos(phase * 0.87 + 0.7) * (uWindAmp * 0.7);
        transformed.x += swayX * windFactor;
        transformed.z += swayZ * windFactor;`;

    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', swayBlock);
  };
  return material;
}

/**
 * Creates a gracefully arched, V-folded tropical palm frond BufferGeometry
 * anchored at the origin (0,0,0) and extending along +Z.
 */
function createCurvedPalmFrondGeometry(): THREE.BufferGeometry {
  const segs = 7;
  const length = 4.25;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const z = u * length;
    // Graceful upward arch then tropical droop
    const archY = Math.sin(u * Math.PI * 0.82) * 0.72 - u * u * 1.55;
    // Tapered frond blade width (narrow petiole -> broad mid-frond -> pointed tip)
    const halfW = Math.sin(Math.pow(u, 0.72) * Math.PI) * 0.68 + 0.04 * (1 - u);
    const vDrop = halfW * 0.24;

    // 3 vertices per cross-section: left edge, raised midrib spine, right edge
    positions.push(-halfW, archY - vDrop, z);
    positions.push(0, archY + 0.06, z);
    positions.push(halfW, archY - vDrop, z);

    if (i < segs) {
      const a = i * 3;
      const b = (i + 1) * 3;
      // Left half of frond blade
      indices.push(a, b, a + 1);
      indices.push(a + 1, b, b + 1);
      // Right half of frond blade
      indices.push(a + 1, b + 1, a + 2);
      indices.push(a + 2, b + 1, b + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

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
  textColor = '#ffffff',
  subtitleColor?: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgTop;
  ctx.fillRect(0, 0, 512, 66);
  ctx.fillStyle = bgBottom;
  ctx.fillRect(0, 66, 512, 62);

  // Subtle gold divider between title and subtitle strips
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(4, 64, 504, 3);

  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 504, 120);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Crisp subtle drop shadow for maximum readability under any lighting
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;

  ctx.fillStyle = textColor;
  ctx.font = '900 40px sans-serif';
  ctx.fillText(title, 256, 38);

  ctx.fillStyle = subtitleColor ?? (bgBottom === '#f8fafc' ? '#b91c1c' : '#fef08a');
  ctx.font = '900 28px sans-serif';
  ctx.fillText(subtitle, 256, 96);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Crisp Indonesian street-food warung banner textures */
function createWarungBannerTexture(variant: number): THREE.CanvasTexture {
  const configs = [
    {
      title: 'PECEL LELE',
      sub: 'LAMONGAN • SAMBAL MANTAP',
      bg: '#facc15',
      stripe: '#dc2626',
      border: '#15803d',
      titleColor: '#b91c1c',
      subColor: '#ffffff',
    },
    {
      title: 'KOPI TUBRUK',
      sub: 'KOPI ASLI • GORENGAN HANGAT',
      bg: '#451a03',
      stripe: '#d97706',
      border: '#fde68a',
      titleColor: '#fef3c7',
      subColor: '#1c1917',
    },
    {
      title: 'SOTO BETAWI',
      sub: 'KUAH SANTAN • ASLI JAKARTA',
      bg: '#14532d',
      stripe: '#eab308',
      border: '#fef08a',
      titleColor: '#ffffff',
      subColor: '#14532d',
    },
  ];
  const cfg = configs[variant % configs.length];

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = cfg.bg;
  ctx.fillRect(0, 0, 512, 82);
  ctx.fillStyle = cfg.stripe;
  ctx.fillRect(0, 82, 512, 46);

  ctx.strokeStyle = cfg.border;
  ctx.lineWidth = 7;
  ctx.strokeRect(4, 4, 504, 120);

  // Decorative corner stars
  ctx.fillStyle = cfg.border;
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★', 34, 42);
  ctx.fillText('★', 478, 42);

  ctx.fillStyle = cfg.titleColor;
  ctx.font = '900 46px sans-serif';
  ctx.fillText(cfg.title, 256, 44);

  ctx.fillStyle = cfg.subColor;
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(cfg.sub, 256, 105);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/* ============================================================================
 * CHEERING ANIMATED CROWD (InstancedMesh, bobbing & waving in useFrame)
 * ============================================================================ */

interface SpectatorSpec {
  x: number;
  y: number;
  z: number;
  yaw: number;
  phase: number;
  speed: number;
  jump: number;
  scale: number;
  shirtColor: THREE.Color;
  skinColor: THREE.Color;
}

const CheeringCrowd: React.FC<{
  track: TrackRuntimeData;
  t?: number;
  theme: 'kota' | 'bali' | 'puncak';
}> = ({ track, t = 0, theme }) => {
  const { spectators, standBlocks } = useMemo(() => {
    const rand = createRng(`crowd_${theme}_${t}`);
    // Ensure every spectator stays safely behind the guardrail (>= wallOffset + 2.8)
    const minSafe = track.wallOffset + 2.8;

    const shirtPalettes: Record<'kota' | 'bali' | 'puncak', string[]> = {
      kota: ['#dc2626', '#f8fafc', '#f59e0b', '#2563eb', '#ef4444', '#16a34a', '#fbbf24'],
      bali: ['#f8fafc', '#f59e0b', '#0ea5e9', '#ec4899', '#eab308', '#14b8a6', '#f97316'],
      puncak: ['#16a34a', '#eab308', '#dc2626', '#0284c7', '#f8fafc', '#ea580c', '#8b5cf6'],
    };
    const skinTones = ['#d4a373', '#c68b59', '#b07447', '#e0b084', '#a4693f'];
    const palette = shirtPalettes[theme];

    const list: SpectatorSpec[] = [];
    const stands: Array<{ pos: [number, number, number]; rotY: number; width: number }> = [];

    // Place cheering crowds flanking BEFORE and AFTER the Start/Finish Gapura pillars
    // so neither stands nor spectators clip into Gapura pillars, guardrails, or buildings
    const standSegments = [-0.018, 0.018];
    const tOffsets = [-0.027, -0.021, -0.015, -0.009, 0.009, 0.015, 0.021, 0.027];

    // Exact lateral distances & riser top heights so every spectator stands cleanly
    // above surfaceY and clearly visible over the 1.05m guardrail (never sunken low)
    const rowConfigs = [
      { lat: track.wallOffset + 2.95, stepY: 0.3 },
      { lat: track.wallOffset + 4.45, stepY: 0.78 },
      { lat: track.wallOffset + 5.85, stepY: 1.28 },
    ];

    for (const side of [-1, 1] as const) {
      // Flanking stepped spectator risers positioned cleanly behind guardrail
      const segmentBaseYs: number[] = [];
      for (const segT of standSegments) {
        const segFrame = getSplineFrame(track, t + segT);
        const standCenter = segFrame.point
          .clone()
          .addScaledVector(segFrame.right, side * (track.wallOffset + 4.45));
        const surfaceY = Math.max(0, segFrame.point.y + 0.06);
        segmentBaseYs.push(surfaceY);
        if (isClearOfTrack(track, standCenter.x, standCenter.z, minSafe + 1.0)) {
          stands.push({
            pos: [standCenter.x, surfaceY, standCenter.z],
            rotY: segFrame.yaw + (side === 1 ? -Math.PI / 2 : Math.PI / 2),
            width: 17.5,
          });
        }
      }

      for (const dt of tOffsets) {
        const f = getSplineFrame(track, t + dt);
        const segIdx = dt < 0 ? 0 : 1;
        const standBaseY = segmentBaseYs[segIdx] ?? 0;
        const surfaceY = Math.max(0, f.point.y + 0.06, standBaseY);
        for (let row = 0; row < rowConfigs.length; row++) {
          const cfg = rowConfigs[row];
          const lat = Math.max(track.wallOffset + 2.8, cfg.lat + (rand() - 0.5) * 0.22);
          const p = f.point.clone().addScaledVector(f.right, side * lat);
          if (!isClearOfTrack(track, p.x, p.z, minSafe)) continue;

          // Face toward the race track
          const faceYaw = f.yaw + (side === 1 ? -Math.PI / 2 : Math.PI / 2) + (rand() - 0.5) * 0.35;
          list.push({
            x: p.x,
            y: surfaceY + cfg.stepY,
            z: p.z,
            yaw: faceYaw,
            phase: rand() * Math.PI * 2,
            speed: 5.2 + rand() * 3.4,
            jump: 0.2 + rand() * 0.22,
            scale: 0.9 + rand() * 0.2,
            shirtColor: new THREE.Color(palette[Math.floor(rand() * palette.length)]),
            skinColor: new THREE.Color(skinTones[Math.floor(rand() * skinTones.length)]),
          });
        }
      }
    }

    return { spectators: list, standBlocks: stands };
  }, [track, t, theme]);

  const legsRef = useRef<THREE.InstancedMesh>(null);
  const torsoRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);
  const leftArmRef = useRef<THREE.InstancedMesh>(null);
  const rightArmRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    if (
      !legsRef.current ||
      !torsoRef.current ||
      !headRef.current ||
      !leftArmRef.current ||
      !rightArmRef.current
    ) {
      return;
    }
    spectators.forEach((s, i) => {
      torsoRef.current!.setColorAt(i, s.shirtColor);
      headRef.current!.setColorAt(i, s.skinColor);
      leftArmRef.current!.setColorAt(i, s.shirtColor);
      rightArmRef.current!.setColorAt(i, s.shirtColor);
    });
    if (torsoRef.current.instanceColor) torsoRef.current.instanceColor.needsUpdate = true;
    if (headRef.current.instanceColor) headRef.current.instanceColor.needsUpdate = true;
    if (leftArmRef.current.instanceColor) leftArmRef.current.instanceColor.needsUpdate = true;
    if (rightArmRef.current.instanceColor) rightArmRef.current.instanceColor.needsUpdate = true;
  }, [spectators]);

  useFrame(({ clock }) => {
    if (
      !legsRef.current ||
      !torsoRef.current ||
      !headRef.current ||
      !leftArmRef.current ||
      !rightArmRef.current
    ) {
      return;
    }
    const elapsed = clock.getElapsedTime();

    for (let i = 0; i < spectators.length; i++) {
      const s = spectators[i];
      const wave = Math.sin(elapsed * s.speed + s.phase);
      const bob = Math.abs(wave) * s.jump;
      const baseY = s.y + bob;
      const cosY = Math.cos(s.yaw);
      const sinY = Math.sin(s.yaw);

      // Legs resting cleanly with feet flush at baseY (surfaceY + bob)
      dummy.position.set(s.x, baseY + 0.28 * s.scale, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(s.scale, s.scale, s.scale);
      dummy.updateMatrix();
      legsRef.current.setMatrixAt(i, dummy.matrix);

      // Torso
      dummy.position.set(s.x, baseY + 0.9 * s.scale, s.z);
      dummy.rotation.set(0, s.yaw, wave * 0.08);
      dummy.scale.set(s.scale, s.scale, s.scale);
      dummy.updateMatrix();
      torsoRef.current.setMatrixAt(i, dummy.matrix);

      // Head
      dummy.position.set(s.x, baseY + 1.52 * s.scale, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(s.scale, s.scale, s.scale);
      dummy.updateMatrix();
      headRef.current.setMatrixAt(i, dummy.matrix);

      // Raised cheering arms
      const armOffset = 0.34 * s.scale;
      const armWave = Math.sin(elapsed * s.speed * 1.15 + s.phase) * 0.38;

      dummy.position.set(s.x + cosY * armOffset, baseY + 1.26 * s.scale, s.z - sinY * armOffset);
      dummy.rotation.set(0.15, s.yaw, 0.55 + armWave);
      dummy.scale.set(s.scale, s.scale, s.scale);
      dummy.updateMatrix();
      leftArmRef.current.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x - cosY * armOffset, baseY + 1.26 * s.scale, s.z + sinY * armOffset);
      dummy.rotation.set(0.15, s.yaw, -0.55 - armWave);
      dummy.scale.set(s.scale, s.scale, s.scale);
      dummy.updateMatrix();
      rightArmRef.current.setMatrixAt(i, dummy.matrix);
    }

    legsRef.current.instanceMatrix.needsUpdate = true;
    torsoRef.current.instanceMatrix.needsUpdate = true;
    headRef.current.instanceMatrix.needsUpdate = true;
    leftArmRef.current.instanceMatrix.needsUpdate = true;
    rightArmRef.current.instanceMatrix.needsUpdate = true;
  });

  if (spectators.length === 0) return null;

  const standColor = theme === 'kota' ? '#475569' : theme === 'bali' ? '#78716c' : '#78350f';

  return (
    <group name={`cheering-crowd-${theme}`}>
      {/* Stepped spectator risers with grounded foundation skirt aligned to rows 0, 1 & 2 */}
      {standBlocks.map((st, idx) => (
        <group key={idx} position={st.pos} rotation={[0, st.rotY, 0]}>
          {/* Solid foundation plinth extending down into carved roadside terrain */}
          <mesh position={[0, -1.2, -0.05]} receiveShadow>
            <boxGeometry args={[st.width, 2.4, 4.4]} />
            <meshStandardMaterial color={standColor} roughness={0.9} />
          </mesh>
          {/* Step 0: front deck top at y = 0.30, centered at row 0 (wallOffset + 2.95) */}
          <mesh position={[0, 0.15, 1.45]} receiveShadow>
            <boxGeometry args={[st.width, 0.3, 1.45]} />
            <meshStandardMaterial color={standColor} roughness={0.85} />
          </mesh>
          {/* Step 1: middle tier top at y = 0.78, centered at row 1 (wallOffset + 4.45) */}
          <mesh position={[0, 0.39, 0]} receiveShadow>
            <boxGeometry args={[st.width, 0.78, 1.45]} />
            <meshStandardMaterial color={standColor} roughness={0.85} />
          </mesh>
          {/* Step 2: back tier top at y = 1.28, centered at row 2 (wallOffset + 5.85) */}
          <mesh position={[0, 0.64, -1.42]} receiveShadow>
            <boxGeometry args={[st.width, 1.28, 1.48]} />
            <meshStandardMaterial color={standColor} roughness={0.85} />
          </mesh>
        </group>
      ))}

      <instancedMesh ref={legsRef} args={[undefined, undefined, spectators.length]} castShadow>
        <cylinderGeometry args={[0.18, 0.2, 0.56, 7]} />
        <meshStandardMaterial color="#1e293b" roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={torsoRef} args={[undefined, undefined, spectators.length]} castShadow>
        <cylinderGeometry args={[0.23, 0.26, 0.78, 7]} />
        <meshStandardMaterial roughness={0.75} />
      </instancedMesh>
      <instancedMesh ref={headRef} args={[undefined, undefined, spectators.length]} castShadow>
        <sphereGeometry args={[0.22, 8, 8]} />
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={leftArmRef} args={[undefined, undefined, spectators.length]}>
        <cylinderGeometry args={[0.072, 0.082, 0.62, 5]} />
        <meshStandardMaterial roughness={0.75} />
      </instancedMesh>
      <instancedMesh ref={rightArmRef} args={[undefined, undefined, spectators.length]}>
        <cylinderGeometry args={[0.072, 0.082, 0.62, 5]} />
        <meshStandardMaterial roughness={0.75} />
      </instancedMesh>
    </group>
  );
};

/* ============================================================================
 * 1. GAPURA KOTA PROPS (Brick Gapura, Warung Banners, Power Poles, Skyline + Monas)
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

const WarungTent: React.FC<{
  placement: PropPlacement;
  bannerTex: THREE.CanvasTexture;
}> = ({ placement, bannerTex }) => {
  const woodPbr = useMemo(() => getWoodPlanksPbr(), []);
  const tarpColors = ['#2563eb', '#f97316', '#15803d'];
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

      {/* Slanted Colorful Tarp Roof */}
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

      {/* Crisp Canvas-Textured Street-Food Sign Banner (PECEL LELE / KOPI TUBRUK / SOTO BETAWI) */}
      <mesh position={[0, 2.75, 1.58]}>
        <boxGeometry args={[4.6, 1.05, 0.08]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.6} />
      </mesh>
      <mesh position={[0, 2.75, 1.64]}>
        <planeGeometry args={[4.5, 0.98]} />
        <meshStandardMaterial map={bannerTex} roughness={0.45} />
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

      {/* Upper floor framed windows with sills */}
      {Array.from({ length: floors - 1 }, (_, fi) => {
        const fy = 4.6 + fi * 3.4;
        if (fy > h - 1.2) return null;
        return (
          <group key={fi} position={[0, fy, d * 0.5 + 0.06]}>
            {[-w * 0.25, w * 0.25].map((wx, wi) => (
              <group key={wi} position={[wx, 0, 0]}>
                <mesh>
                  <boxGeometry args={[1.55, 1.75, 0.14]} />
                  <meshStandardMaterial color="#78350f" roughness={0.8} />
                </mesh>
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
                <mesh position={[0, -0.95, 0.12]}>
                  <boxGeometry args={[1.75, 0.18, 0.3]} />
                  <meshStandardMaterial color="#e2e8f0" roughness={0.7} />
                </mesh>
              </group>
            ))}
          </group>
        );
      })}

      {/* Pitched Indonesian terracotta tiled roof */}
      <mesh position={[0, h + 1.55, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[Math.max(w, d) * 0.78, 2.6, 4]} />
        <meshStandardMaterial color="#b43c14" roughness={0.78} />
      </mesh>
    </group>
  );
};

/** Roadside Indonesian concrete power poles with cross-arms & sagging catenary cables */
const RoadsidePowerLines: React.FC<{ track: TrackRuntimeData }> = ({ track }) => {
  const { poleMats, armMats, cableGeo } = useMemo(() => {
    const minSafe = track.wallOffset + 4.1;
    const poles: THREE.Matrix4[] = [];
    const arms: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const anchorPairs: Array<{ a: THREE.Vector3; b: THREE.Vector3 }> = [];
    const poleHeight = 9.2;

    // Place power poles along outer-right roadside every 18 samples
    for (let i = 4; i < track.samples.length; i += 18) {
      const s = track.samples[i];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      const lat = track.wallOffset + 4.6;
      const p = s.point.clone().addScaledVector(s.right, lat);
      if (!isClearOfTrack(track, p.x, p.z, minSafe)) continue;

      const baseY = Math.max(-0.35, p.y - 0.2);
      dummy.position.set(p.x, baseY + poleHeight * 0.5, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.push(dummy.matrix.clone());

      // Upper cross-arm perpendicular to track
      dummy.position.set(p.x, baseY + poleHeight - 0.65, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      arms.push(dummy.matrix.clone());

      const leftTip = p
        .clone()
        .addScaledVector(s.right, -1.1)
        .setY(baseY + poleHeight - 0.55);
      const rightTip = p
        .clone()
        .addScaledVector(s.right, 1.1)
        .setY(baseY + poleHeight - 0.55);
      anchorPairs.push({ a: leftTip, b: rightTip });
    }

    // Build merged thin hanging catenary cable geometry (2 parallel wires per span)
    const positions: number[] = [];
    const indices: number[] = [];
    let vertCursor = 0;

    const addCableRibbon = (p0: THREE.Vector3, p1: THREE.Vector3, sag: number) => {
      const segs = 8;
      const halfThick = 0.045;
      const up = new THREE.Vector3(0, 1, 0);

      for (let k = 0; k <= segs; k++) {
        const u = k / segs;
        const pt = new THREE.Vector3().lerpVectors(p0, p1, u);
        pt.y -= 4 * u * (1 - u) * sag;

        positions.push(pt.x, pt.y - halfThick, pt.z);
        positions.push(pt.x, pt.y + halfThick, pt.z);

        if (k < segs) {
          const base = vertCursor + k * 2;
          indices.push(base, base + 2, base + 1);
          indices.push(base + 1, base + 2, base + 3);
        }
      }
      // Silence unused var
      void up;
      vertCursor += (segs + 1) * 2;
    };

    for (let i = 0; i < anchorPairs.length; i++) {
      const cur = anchorPairs[i];
      const nxt = anchorPairs[(i + 1) % anchorPairs.length];
      const dist = cur.a.distanceTo(nxt.a);
      if (dist > 6 && dist < 68) {
        const midX = (cur.a.x + nxt.a.x) * 0.5;
        const midZ = (cur.a.z + nxt.a.z) * 0.5;
        if (isClearOfTrack(track, midX, midZ, track.wallOffset + 2.2)) {
          const sag = Math.min(1.6, dist * 0.032);
          addCableRibbon(cur.a, nxt.a, sag);
          addCableRibbon(cur.b, nxt.b, sag * 1.08);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    return { poleMats: poles, armMats: arms, cableGeo: geo };
  }, [track]);

  const poleRef = useRef<THREE.InstancedMesh>(null);
  const armRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    if (poleRef.current) {
      poleMats.forEach((m, i) => poleRef.current!.setMatrixAt(i, m));
      poleRef.current.instanceMatrix.needsUpdate = true;
    }
    if (armRef.current) {
      armMats.forEach((m, i) => armRef.current!.setMatrixAt(i, m));
      armRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [poleMats, armMats]);

  useEffect(() => () => cableGeo.dispose(), [cableGeo]);

  return (
    <group name="roadside-power-lines">
      {poleMats.length > 0 && (
        <instancedMesh ref={poleRef} args={[undefined, undefined, poleMats.length]} castShadow>
          <cylinderGeometry args={[0.14, 0.22, 9.2, 7]} />
          <meshStandardMaterial color="#64748b" roughness={0.85} />
        </instancedMesh>
      )}
      {armMats.length > 0 && (
        <instancedMesh ref={armRef} args={[undefined, undefined, armMats.length]}>
          <boxGeometry args={[2.5, 0.16, 0.16]} />
          <meshStandardMaterial color="#475569" metalness={0.5} roughness={0.5} />
        </instancedMesh>
      )}
      <mesh geometry={cableGeo}>
        <meshStandardMaterial color="#0f172a" roughness={0.8} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
};

/** Procedural crisp curtain-wall skyscraper window grid (albedo + emissive) */
function createSkyscraperWindowTextures(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const width = 256;
  const height = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const aCtx = albedoCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = width;
  emissiveCanvas.height = height;
  const eCtx = emissiveCanvas.getContext('2d')!;

  const rand = createRng('jakarta_tower_windows_v5');

  // Modern glass-and-concrete curtain wall base
  aCtx.fillStyle = '#36455c';
  aCtx.fillRect(0, 0, width, height);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, width, height);

  const cols = 10;
  const rows = 28;
  const cellW = width / cols;
  const cellH = height / rows;
  const padX = 4;
  const padY = 4;

  const warmColors = ['#fde68a', '#fbbf24', '#fef3c7', '#fcd34d'];
  const coolColors = ['#bae6fd', '#e0f2fe', '#7dd3fc', '#f1f5f9'];

  for (let r = 0; r < rows; r++) {
    const ry = r * cellH;

    // Horizontal architectural floor spandrel band
    aCtx.fillStyle = '#253143';
    aCtx.fillRect(0, ry, width, 3);

    // Occasional dark mechanical floor every ~10 floors
    const isMechanical = r === 0 || r === 13 || r === rows - 1;
    // Some office floors have whole strips lit
    const floorLitBias = isMechanical ? 0.0 : rand() > 0.62 ? 0.78 : 0.36;
    const floorWarm = rand() > 0.45;

    for (let c = 0; c < cols; c++) {
      const rx = c * cellW;
      const wx = rx + padX * 0.5;
      const wy = ry + padY * 0.5 + 1;
      const ww = cellW - padX;
      const wh = cellH - padY - 1;

      const isLit = !isMechanical && rand() < floorLitBias;
      if (isLit) {
        const useWarm = rand() < (floorWarm ? 0.75 : 0.25);
        const palette = useWarm ? warmColors : coolColors;
        const litHex = palette[Math.floor(rand() * palette.length)];

        // Crisp lit window pane on both albedo and emissive
        aCtx.fillStyle = litHex;
        aCtx.fillRect(wx, wy, ww, wh);

        // Slight top-to-bottom interior ceiling light gradient on emissive
        const grad = eCtx.createLinearGradient(0, wy, 0, wy + wh);
        grad.addColorStop(0, litHex);
        grad.addColorStop(1, useWarm ? '#d97706' : '#38bdf8');
        eCtx.fillStyle = grad;
        eCtx.fillRect(wx, wy, ww, wh);
      } else {
        // Reflective unlit dark blue-slate curtain glass
        const shade = 34 + Math.floor(rand() * 20);
        aCtx.fillStyle = `rgb(${shade}, ${shade + 14}, ${shade + 32})`;
        aCtx.fillRect(wx, wy, ww, wh);
      }
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  map.needsUpdate = true;

  const emissiveMap = new THREE.CanvasTexture(emissiveCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.anisotropy = 8;
  emissiveMap.needsUpdate = true;

  return { map, emissiveMap };
}

/** Jakarta-inspired distant city skyline with lit skyscraper windows + Iconic Monas Monument (radius 245-315) */
const JakartaSkylineAndMonas: React.FC<{ track: TrackRuntimeData }> = ({ track }) => {
  const windowTextures = useMemo(() => createSkyscraperWindowTextures(), []);

  useEffect(() => {
    return () => {
      windowTextures.map.dispose();
      windowTextures.emissiveMap.dispose();
    };
  }, [windowTextures]);

  const { towerMats, towerColors, crownMats, beaconMats, monasPos } = useMemo(() => {
    const rand = createRng('jakarta_skyline_v3');
    const cx = (track.bounds.minX + track.bounds.maxX) * 0.5;
    const cz = (track.bounds.minZ + track.bounds.maxZ) * 0.5;

    // Place Monas prominently ahead of the Start/Finish straight (-Z), radius ~272m from center
    const monasX = cx - 58;
    const monasZ = cz - 266;

    const towers: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    const crowns: THREE.Matrix4[] = [];
    const beacons: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const palette = ['#8fa3bd', '#9cb0c9', '#7d93b0', '#a8b9cf', '#7f98b8', '#94a3b8'];

    const count = 62;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.08;
      // Leave a clean ceremonial framing gap right around Monas so its obelisk silhouette stands out
      const radius = 248 + rand() * 68;
      const bx = cx + Math.cos(angle) * radius;
      const bz = cz + Math.sin(angle) * radius;
      if (Math.hypot(bx - monasX, bz - monasZ) < 38) continue;

      // Taller Sudirman/Thamrin CBD cluster toward the north (-Z)
      const northBoost = Math.max(0, -Math.sin(angle)) * 42;
      const w = 13 + rand() * 16;
      const d = 13 + rand() * 16;
      const h = 38 + rand() * 68 + northBoost;

      dummy.position.set(bx, h * 0.5 - 3, bz);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      towers.push(dummy.matrix.clone());
      colors.push(new THREE.Color(palette[Math.floor(rand() * palette.length)]));

      // Stepped skyscraper upper crown / spire
      if (h > 68) {
        const cw = w * 0.58;
        const ch = 10 + rand() * 16;
        dummy.position.set(bx, h - 3 + ch * 0.5, bz);
        dummy.scale.set(cw, ch, d * 0.58);
        dummy.updateMatrix();
        crowns.push(dummy.matrix.clone());

        // Glowing rooftop aviation beacon
        dummy.position.set(bx, h - 3 + ch + 2.5, bz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        beacons.push(dummy.matrix.clone());
      }
    }

    return {
      towerMats: towers,
      towerColors: colors,
      crownMats: crowns,
      beaconMats: beacons,
      monasPos: [monasX, -3, monasZ] as [number, number, number],
    };
  }, [track]);

  const towerRef = useRef<THREE.InstancedMesh>(null);
  const crownRef = useRef<THREE.InstancedMesh>(null);
  const beaconRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    if (towerRef.current) {
      towerMats.forEach((m, i) => {
        towerRef.current!.setMatrixAt(i, m);
        towerRef.current!.setColorAt(i, towerColors[i]);
      });
      towerRef.current.instanceMatrix.needsUpdate = true;
      if (towerRef.current.instanceColor) towerRef.current.instanceColor.needsUpdate = true;
    }
    if (crownRef.current) {
      crownMats.forEach((m, i) => crownRef.current!.setMatrixAt(i, m));
      crownRef.current.instanceMatrix.needsUpdate = true;
    }
    if (beaconRef.current) {
      beaconMats.forEach((m, i) => beaconRef.current!.setMatrixAt(i, m));
      beaconRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [towerMats, towerColors, crownMats, beaconMats]);

  return (
    <group name="jakarta-skyline-monas">
      {/* Distant Jakarta CBD Skyscrapers with Procedural Lit Window Grid */}
      {towerMats.length > 0 && (
        <instancedMesh ref={towerRef} args={[undefined, undefined, towerMats.length]}>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial
            map={windowTextures.map}
            emissive="#ffffff"
            emissiveMap={windowTextures.emissiveMap}
            emissiveIntensity={0.85}
            roughness={0.42}
            metalness={0.45}
          />
        </instancedMesh>
      )}
      {crownMats.length > 0 && (
        <instancedMesh ref={crownRef} args={[undefined, undefined, crownMats.length]}>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial
            color="#64748b"
            map={windowTextures.map}
            emissive="#ffffff"
            emissiveMap={windowTextures.emissiveMap}
            emissiveIntensity={0.55}
            roughness={0.45}
            metalness={0.45}
          />
        </instancedMesh>
      )}
      {beaconMats.length > 0 && (
        <instancedMesh ref={beaconRef} args={[undefined, undefined, beaconMats.length]}>
          <sphereGeometry args={[1.1, 6, 6]} />
          <meshStandardMaterial
            color="#fca5a5"
            emissive="#ef4444"
            emissiveIntensity={2.6}
            toneMapped={false}
          />
        </instancedMesh>
      )}

      {/* Iconic Monas (Monumen Nasional) Rising in the Distance */}
      <group position={monasPos} name="monas-monument">
        {/* Square base plaza plinth */}
        <mesh position={[0, 4, 0]}>
          <boxGeometry args={[34, 8, 34]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.65} />
        </mesh>
        {/* Flared Cawan (goblet pedestal) */}
        <mesh position={[0, 14, 0]} rotation={[0, Math.PI / 4, 0]}>
          <cylinderGeometry args={[16, 9, 13, 4]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.5} />
        </mesh>
        <mesh position={[0, 21, 0]}>
          <boxGeometry args={[24, 2.2, 24]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.45} />
        </mesh>
        {/* Tall slender tapering white marble obelisk */}
        <mesh position={[0, 68, 0]} rotation={[0, Math.PI / 4, 0]}>
          <cylinderGeometry args={[4.4, 8.2, 94, 4]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.42} metalness={0.08} />
        </mesh>
        {/* Pelataran Puncak (observation deck crown) */}
        <mesh position={[0, 116.5, 0]}>
          <boxGeometry args={[9.2, 3.2, 9.2]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.45} />
        </mesh>
        {/* Golden Flame Pedestal Collar */}
        <mesh position={[0, 120.5, 0]}>
          <cylinderGeometry args={[2.2, 3.4, 4.8, 8]} />
          <meshStandardMaterial color="#fbbf24" metalness={0.75} roughness={0.25} />
        </mesh>
        {/* Iconic Glowing Gold Flame (Lidah Api Kemerdekaan) */}
        <mesh position={[0, 129.5, 0]}>
          <coneGeometry args={[4.2, 14.5, 8]} />
          <meshStandardMaterial
            color="#fef08a"
            emissive="#f59e0b"
            emissiveIntensity={2.4}
            metalness={0.6}
            roughness={0.2}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, 126.5, 0]}>
          <sphereGeometry args={[3.6, 10, 10]} />
          <meshStandardMaterial
            color="#fde047"
            emissive="#fbbf24"
            emissiveIntensity={2.2}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  );
};

const GapuraKotaWorld: React.FC<{ track: TrackRuntimeData }> = ({ track }) => {
  const warungBannerTextures = useMemo(
    () => [
      createWarungBannerTexture(0),
      createWarungBannerTexture(1),
      createWarungBannerTexture(2),
    ],
    []
  );

  const umbulMat = useMemo(
    () =>
      attachWindSway(new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.55 }), {
        amp: 0.42,
        speed: 2.8,
        minY: -2.8,
        height: 5.5,
        cacheKey: 'umbul_flag',
      }),
    []
  );

  const foliageMat = useMemo(
    () =>
      attachWindSway(new THREE.MeshStandardMaterial({ roughness: 0.82 }), {
        amp: 0.24,
        speed: 1.7,
        minY: -1.1,
        height: 2.2,
        cacheKey: 'kota_foliage',
      }),
    []
  );

  useEffect(() => {
    return () => {
      warungBannerTextures.forEach((t) => t.dispose());
      umbulMat.dispose();
      foliageMat.dispose();
    };
  }, [warungBannerTextures, umbulMat, foliageMat]);

  const {
    warungs,
    umbulMats,
    lampPoleMats,
    lampBulbMats,
    treeTrunkMats,
    treeCrownMats,
    treeCrownColors,
    buildings,
  } = useMemo(() => {
    const rand = createRng('gapura_kota_v3');
    const minSafe = track.wallOffset + 3.6;

    const warungList: PropPlacement[] = [];
    const umbulList: THREE.Matrix4[] = [];
    const lampPoles: THREE.Matrix4[] = [];
    const lampBulbs: THREE.Matrix4[] = [];
    const trunks: THREE.Matrix4[] = [];
    const crowns: THREE.Matrix4[] = [];
    const crownCols: THREE.Color[] = [];
    const bldgs: RukoDef[] = [];

    const dummy = new THREE.Object3D();
    const wallTints = ['#f5e6d8', '#fde6cc', '#f8d8c8', '#e5e7eb', '#fef3c7'];
    const awningColors = ['#dc2626', '#0284c7', '#16a34a', '#d97706'];
    const foliageGreens = ['#15803d', '#16a34a', '#22c55e', '#4d7c0f', '#166534', '#2e7d32'];

    for (let i = 0; i < track.samples.length; i += 4) {
      const s = track.samples[i];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);

      // Umbul-umbul banners every 8 samples
      if (i % 8 === 0) {
        for (const side of [-1, 1] as const) {
          const lat = track.wallOffset + 3.8;
          const p = s.point.clone().addScaledVector(s.right, side * lat);
          if (isClearOfTrack(track, p.x, p.z, minSafe)) {
            dummy.position.set(p.x, Math.max(-0.3, p.y - 0.1) + 3.0, p.z);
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

      // Warung Pecel Lele / Kopi Tubruk / Soto Betawi tents
      if (i % 20 === 6 && i > 10 && i < track.samples.length - 10) {
        const side = rand() > 0.5 ? 1 : -1;
        const lat = track.wallOffset + 7.2 + rand() * 3.0;
        const p = s.point.clone().addScaledVector(s.right, side * lat);
        if (isClearOfTrack(track, p.x, p.z, track.wallOffset + 5.0)) {
          warungList.push({
            position: [p.x, Math.max(-0.35, p.y - 0.15), p.z],
            rotationY: yaw + (side === 1 ? -Math.PI / 2 : Math.PI / 2),
            variant: warungList.length % 3,
          });
        }
      }

      // Multi-cluster layered canopy tropical trees & detailed Ruko buildings
      for (const side of [-1, 1] as const) {
        if (rand() < 0.65) {
          const lat = track.wallOffset + 8.5 + rand() * 24;
          const p = s.point.clone().addScaledVector(s.right, side * lat);
          if (isClearOfTrack(track, p.x, p.z, track.wallOffset + 6.5)) {
            const sc = 0.85 + rand() * 0.72;
            const baseY = Math.max(-0.35, p.y - 0.3);
            const treeRot = rand() * Math.PI * 2;

            // Slight organic trunk lean
            dummy.position.set(p.x, baseY + 2.2 * sc, p.z);
            dummy.rotation.set((rand() - 0.5) * 0.08, treeRot, (rand() - 0.5) * 0.08);
            dummy.scale.set(sc, sc, sc);
            dummy.updateMatrix();
            trunks.push(dummy.matrix.clone());

            // 4 offset organic foliage puffs per tree with varied lush greens
            const puffCount = rand() > 0.4 ? 4 : 3;
            const puffDefs = [
              { ox: 0, oy: 5.2, oz: 0, sx: 2.0, sy: 1.55, sz: 2.0 },
              { ox: 1.15, oy: 4.45, oz: 0.55, sx: 1.55, sy: 1.25, sz: 1.55 },
              { ox: -1.1, oy: 4.6, oz: -0.45, sx: 1.5, sy: 1.2, sz: 1.5 },
              { ox: 0.2, oy: 6.15, oz: -0.55, sx: 1.35, sy: 1.15, sz: 1.35 },
            ];
            const cosR = Math.cos(treeRot);
            const sinR = Math.sin(treeRot);
            const baseGreenIdx = Math.floor(rand() * foliageGreens.length);

            for (let pf = 0; pf < puffCount; pf++) {
              const pd = puffDefs[pf];
              const rx = (pd.ox * cosR - pd.oz * sinR) * sc;
              const rz = (pd.ox * sinR + pd.oz * cosR) * sc;
              dummy.position.set(p.x + rx, baseY + pd.oy * sc, p.z + rz);
              dummy.rotation.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5);
              dummy.scale.set(pd.sx * sc, pd.sy * sc, pd.sz * sc);
              dummy.updateMatrix();
              crowns.push(dummy.matrix.clone());

              const col = new THREE.Color(
                foliageGreens[(baseGreenIdx + pf) % foliageGreens.length]
              );
              col.offsetHSL((rand() - 0.5) * 0.02, 0, (pf === 3 ? 0.04 : 0) + (rand() - 0.5) * 0.04);
              crownCols.push(col);
            }
          }
        }

        // Keep Start/Finish spectator grandstand zone clear of brick Ruko buildings
        if (i % 16 === 0 && i >= 12 && i <= track.samples.length - 12 && rand() < 0.75) {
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
      treeCrownColors: crownCols,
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

    if (crownRef.current) {
      treeCrownColors.forEach((c, i) => crownRef.current!.setColorAt(i, c));
      if (crownRef.current.instanceColor) crownRef.current.instanceColor.needsUpdate = true;
    }
  }, [umbulMats, lampPoleMats, lampBulbMats, treeTrunkMats, treeCrownMats, treeCrownColors]);

  return (
    <group name="gapura-kota-props">
      <Gapura17Arch track={track} t={0} title="DIRGAHAYU RI" subtitle="START • FINISH" />
      <Gapura17Arch track={track} t={0.5} title="NUSANTARA KART" subtitle="MERDEKA!" />

      {/* Cheering spectators flanking the Start/Finish Gapura */}
      <CheeringCrowd track={track} t={0} theme="kota" />

      {/* Roadside utility power poles with sagging cables */}
      <RoadsidePowerLines track={track} />

      {/* Distant Jakarta skyline & glowing Monas monument */}
      <JakartaSkylineAndMonas track={track} />

      {warungs.map((w, idx) => (
        <WarungTent
          key={idx}
          placement={w}
          bannerTex={warungBannerTextures[w.variant % warungBannerTextures.length]}
        />
      ))}

      {/* Wind-animated Umbul-umbul banners */}
      {umbulMats.length > 0 && (
        <instancedMesh
          ref={umbulRef}
          args={[undefined, undefined, umbulMats.length]}
          material={umbulMat}
          castShadow
        >
          <coneGeometry args={[0.55, 6.2, 4]} />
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
          <cylinderGeometry args={[0.28, 0.44, 4.5, 6]} />
          <meshStandardMaterial color="#78350f" roughness={0.9} />
        </instancedMesh>
      )}

      {/* Wind-animated multi-cluster layered tree canopies */}
      {treeCrownMats.length > 0 && (
        <instancedMesh
          ref={crownRef}
          args={[undefined, undefined, treeCrownMats.length]}
          material={foliageMat}
          castShadow
        >
          <icosahedronGeometry args={[1, 1]} />
        </instancedMesh>
      )}

      {buildings.map((b, idx) => (
        <DetailedRukoBuilding key={idx} def={b} />
      ))}
    </group>
  );
};

/* ============================================================================
 * 2. PANTAI DEWATA PROPS (Candi Bentar, Wind Palms, Gunung Agung, Coastal Cliffs)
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
        ? createBannerTexture(
            'PANTAI DEWATA',
            'BALI - START',
            '#991b1b',
            '#78350f',
            '#ffffff',
            '#fef3c7'
          )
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

          <mesh position={[side * 0.65, 9.15, 0]} castShadow>
            <coneGeometry args={[0.52, 1.35, 6]} />
            <meshStandardMaterial color="#d97706" metalness={0.65} roughness={0.28} />
          </mesh>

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

const BaleBengong: React.FC<{ placement: PropPlacement }> = ({ placement }) => {
  const stonePbr = useMemo(() => getBaliStonePbr(), []);
  const woodPbr = useMemo(() => getWoodPlanksPbr(), []);

  return (
    <group position={placement.position} rotation={[0, placement.rotationY, 0]}>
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

/** Majestic Gunung Agung volcano + layered coastal rock cliffs on the Bali ocean horizon */
const GunungAgungAndCliffs: React.FC<{ track: TrackRuntimeData }> = ({ track }) => {
  const { volcanoGeo, volcanoPos, cliffMats, cliffColors } = useMemo(() => {
    const rand = createRng('bali_horizon_v3');
    const cx = (track.bounds.minX + track.bounds.maxX) * 0.5;
    const cz = (track.bounds.minZ + track.bounds.maxZ) * 0.5;

    // Prominent Gunung Agung volcanic cone across the northern ocean horizon (radius ~288m)
    const vx = cx + 22;
    const vz = cz - 286;

    // Sculpted stratified volcanic cone with radial ridges & summit crater
    const radSegs = 36;
    const ringSegs = 12;
    const maxRadius = 128;
    const peakHeight = 112;
    const pos: number[] = [];
    const cols: number[] = [];
    const idx: number[] = [];

    const colJungle = new THREE.Color('#14532d');
    const colMid = new THREE.Color('#334155');
    const colBasalt = new THREE.Color('#475569');
    const colPeak = new THREE.Color('#94a3b8');

    for (let r = 0; r <= ringSegs; r++) {
      const v = r / ringSegs; // 0 = base, 1 = summit crater
      // Exponential flaring volcano silhouette
      const radius = maxRadius * Math.pow(1 - v, 1.18) + 8.5 * v;
      for (let a = 0; a <= radSegs; a++) {
        const theta = (a / radSegs) * Math.PI * 2;
        const ridge =
          Math.sin(theta * 7 + v * 2.5) * 4.2 +
          Math.cos(theta * 13 - v * 3.0) * 2.1 +
          Math.sin(theta * 3) * 5.0;
        const rMod = radius + ridge * (1 - v * 0.75);
        const x = Math.cos(theta) * rMod;
        const z = Math.sin(theta) * rMod;

        // Slight crater rim dip at the very top
        let y = Math.pow(v, 1.15) * peakHeight;
        if (r === ringSegs) {
          y -= 4.5 + Math.sin(theta * 5) * 2.2;
        } else {
          y += Math.sin(theta * 9 + r) * 1.4 * v;
        }

        pos.push(x, y, z);

        // Elevation color gradient
        const c = new THREE.Color();
        if (v < 0.35) {
          c.lerpColors(colJungle, colMid, v / 0.35);
        } else if (v < 0.78) {
          c.lerpColors(colMid, colBasalt, (v - 0.35) / 0.43);
        } else {
          c.lerpColors(colBasalt, colPeak, (v - 0.78) / 0.22);
        }
        cols.push(c.r, c.g, c.b);
      }
    }

    const stride = radSegs + 1;
    for (let r = 0; r < ringSegs; r++) {
      for (let a = 0; a < radSegs; a++) {
        const p0 = r * stride + a;
        const p1 = p0 + 1;
        const p2 = p0 + stride;
        const p3 = p2 + 1;
        idx.push(p0, p2, p1);
        idx.push(p1, p2, p3);
      }
    }

    const vGeo = new THREE.BufferGeometry();
    vGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    vGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    vGeo.setIndex(idx);
    vGeo.computeVertexNormals();

    // Layered coastal rock cliffs & Uluwatu sea stacks at radius 242-312m
    const cliffs: THREE.Matrix4[] = [];
    const cColors: THREE.Color[] = [];
    const dummy = new THREE.Object3D();
    const rockPalette = ['#57534e', '#78716c', '#64748b', '#52525b'];

    for (let i = 0; i < 34; i++) {
      const ang = (i / 34) * Math.PI * 2 + (rand() - 0.5) * 0.1;
      const rad = 245 + rand() * 65;
      const rx = cx + Math.cos(ang) * rad;
      const rz = cz + Math.sin(ang) * rad;

      // Keep Gunung Agung vista open
      if (Math.hypot(rx - vx, rz - vz) < 135) continue;

      const w = 18 + rand() * 24;
      const h = 16 + rand() * 34;
      const d = 16 + rand() * 22;

      dummy.position.set(rx, h * 0.35 - 4, rz);
      dummy.rotation.set((rand() - 0.5) * 0.15, rand() * Math.PI * 2, (rand() - 0.5) * 0.15);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      cliffs.push(dummy.matrix.clone());
      cColors.push(new THREE.Color(rockPalette[Math.floor(rand() * rockPalette.length)]));
    }

    return {
      volcanoGeo: vGeo,
      volcanoPos: [vx, -4, vz] as [number, number, number],
      cliffMats: cliffs,
      cliffColors: cColors,
    };
  }, [track]);

  const cliffRef = useRef<THREE.InstancedMesh>(null);
  const cloudRingRef = useRef<THREE.Group>(null);

  useEffect(() => {
    if (cliffRef.current) {
      cliffMats.forEach((m, i) => {
        cliffRef.current!.setMatrixAt(i, m);
        cliffRef.current!.setColorAt(i, cliffColors[i]);
      });
      cliffRef.current.instanceMatrix.needsUpdate = true;
      if (cliffRef.current.instanceColor) cliffRef.current.instanceColor.needsUpdate = true;
    }
  }, [cliffMats, cliffColors]);

  useEffect(() => () => volcanoGeo.dispose(), [volcanoGeo]);

  useFrame(({ clock }) => {
    if (cloudRingRef.current) {
      cloudRingRef.current.rotation.y = clock.getElapsedTime() * 0.03;
    }
  });

  return (
    <group name="gunung-agung-and-cliffs">
      {/* Gunung Agung Volcanic Peak */}
      <group position={volcanoPos}>
        <mesh geometry={volcanoGeo}>
          <meshStandardMaterial vertexColors roughness={0.92} flatShading />
        </mesh>
        {/* Drifting tropical cloud collar around Gunung Agung */}
        <group ref={cloudRingRef} position={[0, 74, 0]}>
          {[0, 1, 2, 3, 4, 5].map((ci) => {
            const a = (ci / 6) * Math.PI * 2;
            return (
              <mesh
                key={ci}
                position={[Math.cos(a) * 44, Math.sin(ci * 2) * 3, Math.sin(a) * 44]}
                scale={[22, 5.5, 16]}
              >
                <dodecahedronGeometry args={[1, 1]} />
                <meshStandardMaterial color="#f8fafc" transparent opacity={0.48} roughness={1} />
              </mesh>
            );
          })}
        </group>
      </group>

      {/* Layered Coastal Rock Cliffs */}
      {cliffMats.length > 0 && (
        <instancedMesh ref={cliffRef} args={[undefined, undefined, cliffMats.length]}>
          <dodecahedronGeometry args={[1, 1]} />
          <meshStandardMaterial roughness={0.92} flatShading />
        </instancedMesh>
      )}
    </group>
  );
};

const PantaiDewataWorld: React.FC<{ track: TrackRuntimeData }> = ({ track }) => {
  const frondGeo = useMemo(() => createCurvedPalmFrondGeometry(), []);
  const frondMat = useMemo(
    () =>
      attachWindSway(
        new THREE.MeshStandardMaterial({ roughness: 0.68, side: THREE.DoubleSide }),
        {
          amp: 0.34,
          speed: 2.1,
          minY: 0.4,
          height: 3.6,
          radial: true,
          cacheKey: 'palm_frond',
        }
      ),
    []
  );

  useEffect(() => {
    return () => {
      frondGeo.dispose();
      frondMat.dispose();
    };
  }, [frondGeo, frondMat]);

  const {
    palmTrunkMats,
    palmCoconutMats,
    palmFrondMats,
    palmFrondColors,
    bales,
    umbrellas,
    boats,
  } = useMemo(() => {
    const rand = createRng('pantai_dewata_v3');
    const minSafe = track.wallOffset + 3.8;

    const pTrunks: THREE.Matrix4[] = [];
    const pCoconuts: THREE.Matrix4[] = [];
    const pFronds: THREE.Matrix4[] = [];
    const pFrondCols: THREE.Color[] = [];
    const baleList: PropPlacement[] = [];
    const umbrellaList: Array<{ pos: [number, number, number]; color: string }> = [];
    const boatList: Array<{ pos: [number, number, number]; rotY: number; phase: number }> = [];

    const umbColors = ['#ef4444', '#0ea5e9', '#f59e0b', '#ec4899'];
    const palmGreens = ['#15803d', '#16a34a', '#22c55e', '#4d7c0f', '#166534'];
    const dummy = new THREE.Object3D();
    const localObj = new THREE.Object3D();
    const palmRoot = new THREE.Object3D();

    for (let i = 0; i < track.samples.length; i += 4) {
      const s = track.samples[i];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);

      // Instanced curved multi-frond Pohon Kelapa palms
      for (const side of [-1, 1] as const) {
        if (rand() < 0.58) {
          const lat = track.wallOffset + 5.2 + rand() * 18;
          const p = s.point.clone().addScaledVector(s.right, side * lat);
          if (isClearOfTrack(track, p.x, p.z, minSafe + 1.0)) {
            const sc = 0.85 + rand() * 0.55;
            const rotY = rand() * Math.PI * 2;
            const baseY = Math.max(-0.5, p.y - 0.3);

            palmRoot.position.set(p.x, baseY, p.z);
            palmRoot.rotation.set(0, rotY, 0);
            palmRoot.scale.set(sc, sc, sc);
            palmRoot.updateMatrix();

            // 3 gracefully curving trunk segments
            const segDefs = [
              { y: 1.5, z: 0.0, rx: 0.08, sx: 1.0, sy: 1.0 },
              { y: 4.3, z: 0.35, rx: 0.16, sx: 0.8, sy: 0.94 },
              { y: 6.8, z: 0.95, rx: 0.24, sx: 0.62, sy: 0.82 },
            ];
            for (const seg of segDefs) {
              localObj.position.set(0, seg.y, seg.z);
              localObj.rotation.set(seg.rx, 0, 0);
              localObj.scale.set(seg.sx, seg.sy, seg.sx);
              localObj.updateMatrix();
              dummy.matrix.multiplyMatrices(palmRoot.matrix, localObj.matrix);
              pTrunks.push(dummy.matrix.clone());
            }

            // Cluster of 3 coconuts under the crown
            for (let c = 0; c < 3; c++) {
              localObj.position.set(Math.cos(c * 2.1) * 0.32, 7.8, 1.3 + Math.sin(c * 2.1) * 0.32);
              localObj.rotation.set(0, 0, 0);
              localObj.scale.set(1, 1, 1);
              localObj.updateMatrix();
              dummy.matrix.multiplyMatrices(palmRoot.matrix, localObj.matrix);
              pCoconuts.push(dummy.matrix.clone());
            }

            // 9 curved fronds in 2 lush tiered rings (6 lower + 3 upper)
            const greenBase = Math.floor(rand() * palmGreens.length);
            for (let f = 0; f < 9; f++) {
              const isUpper = f >= 6;
              const ringAngle = isUpper
                ? ((f - 6) / 3) * Math.PI * 2 + 0.5
                : (f / 6) * Math.PI * 2;
              const pitch = isUpper ? -0.35 : 0.08 + (rand() - 0.5) * 0.16;
              const fScale = isUpper ? 0.78 : 0.95 + rand() * 0.18;

              localObj.position.set(0, isUpper ? 8.22 : 8.02, 1.3);
              localObj.rotation.set(pitch, ringAngle, 0, 'YXZ');
              localObj.scale.set(fScale, fScale, fScale);
              localObj.updateMatrix();
              dummy.matrix.multiplyMatrices(palmRoot.matrix, localObj.matrix);
              pFronds.push(dummy.matrix.clone());

              const fCol = new THREE.Color(palmGreens[(greenBase + f) % palmGreens.length]);
              if (isUpper) fCol.offsetHSL(0.01, 0.05, 0.05);
              pFrondCols.push(fCol);
            }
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

      // Place beach umbrellas ONLY on flat, low-lying coastal sand (skip steep hillsides/cliffs)
      if (
        i % 14 === 2 &&
        s.point.y <= 0.85 &&
        Math.abs(s.tangent.y) <= 0.035 &&
        Math.abs(s.bankAngle) <= 0.06
      ) {
        const side = rand() > 0.5 ? 1 : -1;
        const lat = track.wallOffset + 10.5 + rand() * 8.5;
        const p = s.point.clone().addScaledVector(s.right, side * lat);
        if (isClearOfTrack(track, p.x, p.z, track.wallOffset + 8.5)) {
          // Sample Pantai Dewata terrain height & slope so umbrella poles never bury in slopes
          const sampleBeachY = (wx: number, wz: number) => {
            let minDistSq = Infinity;
            let closestY = 0;
            for (let k = 0; k < track.samples.length; k += 2) {
              const sp = track.samples[k].point;
              const dx = wx - sp.x;
              const dz = wz - sp.z;
              const dSq = dx * dx + dz * dz;
              if (dSq < minDistSq) {
                minDistSq = dSq;
                closestY = sp.y;
              }
            }
            const dist = Math.sqrt(minDistSq);
            const corridorInner = track.wallOffset + 8;
            const corridorOuter = track.wallOffset + 28;
            const hillBlend = THREE.MathUtils.smoothstep(dist, corridorInner, corridorOuter + 28);
            const dropToSea = THREE.MathUtils.smoothstep(dist, corridorInner + 10, corridorOuter + 65);
            const wave1 = Math.sin(wx * 0.016) * Math.cos(wz * 0.015);
            const wave2 = Math.sin(wx * 0.038 + wz * 0.025);
            const dune = (wave1 * 2.2 + wave2 * 1.1) * hillBlend * (1 - dropToSea);
            const rawY = -0.45 + dune - dropToSea * 4.5;
            const carvedY = Math.min(rawY, closestY - 2.2);
            if (dist <= corridorInner) return carvedY;
            if (dist < corridorOuter) {
              const blend = THREE.MathUtils.smoothstep(dist, corridorInner, corridorOuter);
              return THREE.MathUtils.lerp(carvedY, rawY, blend);
            }
            return rawY;
          };

          const y0 = sampleBeachY(p.x, p.z);
          const yx = sampleBeachY(p.x + 1.5, p.z);
          const yz = sampleBeachY(p.x, p.z + 1.5);
          const slope = Math.hypot(yx - y0, yz - y0) / 1.5;

          if (y0 > -0.95 && y0 < 0.75 && slope < 0.2) {
            umbrellaList.push({
              pos: [p.x, y0 - 0.04, p.z],
              color: umbColors[Math.floor(rand() * umbColors.length)],
            });
          }
        }
      }
    }

    const cx = (track.bounds.minX + track.bounds.maxX) * 0.5;
    const cz = (track.bounds.minZ + track.bounds.maxZ) * 0.5;
    for (let b = 0; b < 10; b++) {
      const ang = (b / 10) * Math.PI * 2 + 0.25;
      const radius = 200 + rand() * 45;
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

    return {
      palmTrunkMats: pTrunks,
      palmCoconutMats: pCoconuts,
      palmFrondMats: pFronds,
      palmFrondColors: pFrondCols,
      bales: baleList,
      umbrellas: umbrellaList,
      boats: boatList,
    };
  }, [track]);

  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const coconutRef = useRef<THREE.InstancedMesh>(null);
  const frondRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    if (trunkRef.current) {
      palmTrunkMats.forEach((m, i) => trunkRef.current!.setMatrixAt(i, m));
      trunkRef.current.instanceMatrix.needsUpdate = true;
    }
    if (coconutRef.current) {
      palmCoconutMats.forEach((m, i) => coconutRef.current!.setMatrixAt(i, m));
      coconutRef.current.instanceMatrix.needsUpdate = true;
    }
    if (frondRef.current) {
      palmFrondMats.forEach((m, i) => {
        frondRef.current!.setMatrixAt(i, m);
        frondRef.current!.setColorAt(i, palmFrondColors[i]);
      });
      frondRef.current.instanceMatrix.needsUpdate = true;
      if (frondRef.current.instanceColor) frondRef.current.instanceColor.needsUpdate = true;
    }
  }, [palmTrunkMats, palmCoconutMats, palmFrondMats, palmFrondColors]);

  return (
    <group name="pantai-dewata-props">
      <CandiBentarGate track={track} t={0} withBanner />
      <CandiBentarGate track={track} t={0.35} />
      <CandiBentarGate track={track} t={0.68} />

      {/* Cheering spectators flanking the Balinese Candi Bentar start gate */}
      <CheeringCrowd track={track} t={0} theme="bali" />

      {/* Majestic Gunung Agung & Layered Coastal Rock Cliffs */}
      <GunungAgungAndCliffs track={track} />

      {/* Instanced Curved Multi-Frond Pohon Kelapa Palms with Wind Sway */}
      {palmTrunkMats.length > 0 && (
        <instancedMesh ref={trunkRef} args={[undefined, undefined, palmTrunkMats.length]} castShadow>
          <cylinderGeometry args={[0.25, 0.36, 3.2, 7]} />
          <meshStandardMaterial color="#854d0e" roughness={0.9} />
        </instancedMesh>
      )}
      {palmCoconutMats.length > 0 && (
        <instancedMesh ref={coconutRef} args={[undefined, undefined, palmCoconutMats.length]}>
          <sphereGeometry args={[0.24, 7, 7]} />
          <meshStandardMaterial color="#5c2d0c" roughness={0.85} />
        </instancedMesh>
      )}
      {palmFrondMats.length > 0 && (
        <instancedMesh
          ref={frondRef}
          args={[frondGeo, frondMat, palmFrondMats.length]}
          castShadow
        />
      )}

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
 * 3. PUNCAK TEH PROPS (Gapura Puncak, Wind Tea Bushes & Pines, Misty Mountain Ridges)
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
          <mesh position={[-side * 1.4, 7.1, 0]} rotation={[0, 0, side * 0.65]} castShadow>
            <boxGeometry args={[0.35, 2.3, 0.45]} />
            <meshStandardMaterial color="#5c2d0c" roughness={0.85} />
          </mesh>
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
      <mesh position={[0, 9.45, 0.95]} rotation={[0.42, 0, 0]} castShadow>
        <boxGeometry args={[spanWidth + 2.8, 0.28, 2.2]} />
        <meshStandardMaterial color="#14532d" roughness={0.82} />
      </mesh>
      <mesh position={[0, 9.45, -0.95]} rotation={[-0.42, 0, 0]} castShadow>
        <boxGeometry args={[spanWidth + 2.8, 0.28, 2.2]} />
        <meshStandardMaterial color="#14532d" roughness={0.82} />
      </mesh>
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

/** Dramatic multi-layered misty highland mountain ridges encircling the Puncak tea valley */
const MistyMountainRidges: React.FC<{ track: TrackRuntimeData }> = ({ track }) => {
  const { innerGeo, outerGeo, center } = useMemo(() => {
    const cx = (track.bounds.minX + track.bounds.maxX) * 0.5;
    const cz = (track.bounds.minZ + track.bounds.maxZ) * 0.5;

    const buildRidgeRing = (
      innerRadius: number,
      outerRadius: number,
      baseHeight: number,
      peakAmp: number,
      freqA: number,
      freqB: number,
      seedPhase: number,
      baseColHex: string,
      peakColHex: string
    ) => {
      const segs = 72;
      const pos: number[] = [];
      const cols: number[] = [];
      const idx: number[] = [];
      const baseCol = new THREE.Color(baseColHex);
      const peakCol = new THREE.Color(peakColHex);

      for (let i = 0; i <= segs; i++) {
        const theta = (i / segs) * Math.PI * 2;
        const ridgeH =
          baseHeight +
          Math.abs(Math.sin(theta * freqA + seedPhase)) * peakAmp +
          Math.sin(theta * freqB - seedPhase * 1.4) * (peakAmp * 0.35) +
          Math.cos(theta * (freqA + freqB)) * (peakAmp * 0.18);

        const midR = (innerRadius + outerRadius) * 0.5 + Math.sin(theta * freqA) * 10;

        // 3 vertices per angular slice: inner foot, high ridge crest, outer foot
        const ix = Math.cos(theta) * innerRadius;
        const iz = Math.sin(theta) * innerRadius;
        const mx = Math.cos(theta) * midR;
        const mz = Math.sin(theta) * midR;
        const ox = Math.cos(theta) * outerRadius;
        const oz = Math.sin(theta) * outerRadius;

        pos.push(ix, -10, iz);
        pos.push(mx, ridgeH, mz);
        pos.push(ox, -12, oz);

        cols.push(baseCol.r, baseCol.g, baseCol.b);
        cols.push(peakCol.r, peakCol.g, peakCol.b);
        cols.push(baseCol.r, baseCol.g, baseCol.b);

        if (i < segs) {
          const a = i * 3;
          const b = (i + 1) * 3;
          // Inner slope facing the tea valley
          idx.push(a, a + 1, b);
          idx.push(a + 1, b + 1, b);
          // Outer back slope
          idx.push(a + 1, a + 2, b + 1);
          idx.push(a + 2, b + 2, b + 1);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      return geo;
    };

    // Inner lush emerald highland ridge ring (radius ~242-274m)
    const inner = buildRidgeRing(238, 280, 36, 42, 5, 11, 0.7, '#14532d', '#2d6a4f');
    // Outer towering misty blue-slate peaks (radius ~276-322m)
    const outer = buildRidgeRing(274, 324, 62, 66, 4, 9, 2.2, '#1e3a5f', '#94a3b8');

    return { innerGeo: inner, outerGeo: outer, center: [cx, 0, cz] as [number, number, number] };
  }, [track]);

  useEffect(() => {
    return () => {
      innerGeo.dispose();
      outerGeo.dispose();
    };
  }, [innerGeo, outerGeo]);

  return (
    <group position={center} name="puncak-misty-mountain-ridges">
      <mesh geometry={innerGeo}>
        <meshStandardMaterial vertexColors roughness={0.95} flatShading />
      </mesh>
      <mesh geometry={outerGeo}>
        <meshStandardMaterial vertexColors roughness={0.95} flatShading />
      </mesh>
    </group>
  );
};

const PuncakTehWorld: React.FC<{ track: TrackRuntimeData }> = ({ track }) => {
  const stonePbr = useMemo(() => getBaliStonePbr(), []);

  const teaBushMat = useMemo(
    () =>
      attachWindSway(new THREE.MeshStandardMaterial({ roughness: 0.84 }), {
        amp: 0.12,
        speed: 2.0,
        minY: -0.25,
        height: 1.25,
        cacheKey: 'tea_bush',
      }),
    []
  );

  const pineFoliageMat = useMemo(
    () =>
      attachWindSway(new THREE.MeshStandardMaterial({ roughness: 0.86 }), {
        amp: 0.26,
        speed: 1.4,
        minY: -2.2,
        height: 4.5,
        cacheKey: 'puncak_pine',
      }),
    []
  );

  useEffect(() => {
    return () => {
      teaBushMat.dispose();
      pineFoliageMat.dispose();
    };
  }, [teaBushMat, pineFoliageMat]);

  const {
    teaBushMats,
    teaBushColors,
    pineTrunkMats,
    pineTopMats,
    pineTopColors,
    rockMats,
    lanternPostMats,
    lanternGlowMats,
    gazebos,
  } = useMemo(() => {
    const rand = createRng('puncak_teh_v3');
    const minSafe = track.wallOffset + 3.6;

    const bushes: THREE.Matrix4[] = [];
    const bushCols: THREE.Color[] = [];
    const pTrunks: THREE.Matrix4[] = [];
    const pTops: THREE.Matrix4[] = [];
    const pTopCols: THREE.Color[] = [];
    const rocks: THREE.Matrix4[] = [];
    const lPosts: THREE.Matrix4[] = [];
    const lGlows: THREE.Matrix4[] = [];
    const gazeboList: PropPlacement[] = [];

    const teaPalette = ['#16a34a', '#22c55e', '#4ade80', '#15803d', '#65a30d'];
    const pinePalette = ['#14532d', '#166534', '#1e4d2b', '#0f3f24'];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < track.samples.length; i += 3) {
      const s = track.samples[i];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);

      const distFromStart = Math.min(s.t, 1 - s.t);
      for (const side of [-1, 1] as const) {
        for (let row = 0; row < 3; row++) {
          // Keep the start-straight cheering grandstands clear of inner-row tea bushes
          if (distFromStart < 0.036 && row === 0) continue;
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

            const tCol = new THREE.Color(teaPalette[Math.floor(rand() * teaPalette.length)]);
            tCol.offsetHSL(0, 0, row * 0.025);
            bushCols.push(tCol);
          }
        }

        // Layered 3-tier highland pine trees with wind sway
        if (i % 6 === 0 && rand() < 0.75) {
          const lat = track.wallOffset + 15 + rand() * 24;
          const p = s.point.clone().addScaledVector(s.right, side * lat);
          if (isClearOfTrack(track, p.x, p.z, track.wallOffset + 10)) {
            const sc = 0.9 + rand() * 0.8;
            const baseY = p.y - 0.5;
            const treeRot = rand() * Math.PI * 2;
            dummy.position.set(p.x, baseY + 2.2 * sc, p.z);
            dummy.rotation.set(0, treeRot, 0);
            dummy.scale.set(sc, sc, sc);
            dummy.updateMatrix();
            pTrunks.push(dummy.matrix.clone());

            const basePineCol = new THREE.Color(
              pinePalette[Math.floor(rand() * pinePalette.length)]
            );
            // 3 stacked pine canopy tiers
            const tierDefs = [
              { y: 4.8, sxy: 1.15, sy: 0.72 },
              { y: 6.7, sxy: 0.9, sy: 0.68 },
              { y: 8.4, sxy: 0.62, sy: 0.62 },
            ];
            for (let tIdx = 0; tIdx < tierDefs.length; tIdx++) {
              const td = tierDefs[tIdx];
              dummy.position.set(p.x, baseY + td.y * sc, p.z);
              dummy.rotation.set(0, treeRot + tIdx * 0.7, 0);
              dummy.scale.set(sc * td.sxy, sc * td.sy, sc * td.sxy);
              dummy.updateMatrix();
              pTops.push(dummy.matrix.clone());

              const tierCol = basePineCol.clone().offsetHSL(0, 0, tIdx * 0.03);
              pTopCols.push(tierCol);
            }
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
      teaBushColors: bushCols,
      pineTrunkMats: pTrunks,
      pineTopMats: pTops,
      pineTopColors: pTopCols,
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

    if (bushRef.current) {
      teaBushColors.forEach((c, i) => bushRef.current!.setColorAt(i, c));
      if (bushRef.current.instanceColor) bushRef.current.instanceColor.needsUpdate = true;
    }
    if (pineTopRef.current) {
      pineTopColors.forEach((c, i) => pineTopRef.current!.setColorAt(i, c));
      if (pineTopRef.current.instanceColor) pineTopRef.current.instanceColor.needsUpdate = true;
    }
  }, [
    teaBushMats,
    teaBushColors,
    pineTrunkMats,
    pineTopMats,
    pineTopColors,
    rockMats,
    lanternPostMats,
    lanternGlowMats,
  ]);

  return (
    <group name="puncak-teh-props">
      <GapuraPuncakArch track={track} t={0} />

      {/* Cheering spectators by the wooden Gapura Puncak */}
      <CheeringCrowd track={track} t={0} theme="puncak" />

      {/* Multi-layered misty highland mountain ridges encircling the valley */}
      <MistyMountainRidges track={track} />

      {/* Wind-animated terraced tea bushes */}
      {teaBushMats.length > 0 && (
        <instancedMesh
          ref={bushRef}
          args={[undefined, undefined, teaBushMats.length]}
          material={teaBushMat}
          castShadow
          receiveShadow
        >
          <sphereGeometry args={[1, 8, 6]} />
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

      {/* Wind-animated 3-tier highland pine canopies */}
      {pineTopMats.length > 0 && (
        <instancedMesh
          ref={pineTopRef}
          args={[undefined, undefined, pineTopMats.length]}
          material={pineFoliageMat}
          castShadow
        >
          <coneGeometry args={[2.3, 5.2, 7]} />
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

  return (
    <>
      <WindClockDriver />
      {trackId === 'gapura_kota' && <GapuraKotaWorld track={track} />}
      {trackId === 'pantai_dewata' && <PantaiDewataWorld track={track} />}
      {trackId === 'puncak_teh' && <PuncakTehWorld track={track} />}
    </>
  );
};

export default IndonesianProps;
