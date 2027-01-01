import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { MeshReflectorMaterial } from '@react-three/drei';
import { QualityPreset, TrackId } from '../types/game';
import { useGameStore } from '../store/gameStore';
import { getTrackData, TrackRuntimeData, TrackSample } from '../tracks/trackMath';
import { getDirtPbr, getWetAsphaltPbr, getWornAsphaltPbr } from './pbrTextures';

function createCheckeredTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const cols = 16;
  const rows = 4;
  const cw = canvas.width / cols;
  const ch = canvas.height / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f172a';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }

  // Red Indonesian border strips at leading and trailing edges
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 118, 512, 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createBoostPadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Dark metallic tech base
  ctx.fillStyle = '#09111f';
  ctx.fillRect(0, 0, 256, 512);

  // Subtle side neon rails
  ctx.fillStyle = '#06b6d4';
  ctx.fillRect(8, 0, 12, 512);
  ctx.fillRect(236, 0, 12, 512);

  // Three glowing curved chevron arrows pointing forward
  const drawChevron = (yCenter: number, color: string, glowColor: string) => {
    ctx.save();
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 22;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(128, yCenter - 58);
    ctx.lineTo(220, yCenter + 22);
    ctx.lineTo(192, yCenter + 54);
    ctx.lineTo(128, yCenter - 6);
    ctx.lineTo(64, yCenter + 54);
    ctx.lineTo(36, yCenter + 22);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawChevron(95, '#38bdf8', '#22d3ee');
  drawChevron(256, '#fbbf24', '#f59e0b');
  drawChevron(417, '#38bdf8', '#22d3ee');

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds a closed ribbon BufferGeometry along track samples.
 */
function buildRoadRibbonGeometry(track: TrackRuntimeData): THREE.BufferGeometry {
  const { samples, roadWidth, length } = track;
  const n = samples.length;
  const halfW = roadWidth * 0.5;
  const uvRepeatV = Math.round(length / 18);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const v = (i / n) * uvRepeatV;

    const lx = s.point.x - s.right.x * halfW;
    const ly = s.point.y - s.right.y * halfW;
    const lz = s.point.z - s.right.z * halfW;

    const rx = s.point.x + s.right.x * halfW;
    const ry = s.point.y + s.right.y * halfW;
    const rz = s.point.z + s.right.z * halfW;

    positions.push(lx, ly, lz, rx, ry, rz);
    normals.push(s.up.x, s.up.y, s.up.z, s.up.x, s.up.y, s.up.z);
    uvs.push(0, v, 1, v);
  }

  for (let i = 0; i < n; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds alternating red/white racing kerbs on both edges of the road.
 */
function buildKerbGeometry(track: TrackRuntimeData): THREE.BufferGeometry {
  const { samples, roadWidth } = track;
  const n = samples.length;
  const halfW = roadWidth * 0.5;
  const innerOffset = halfW - 0.12;
  const outerOffset = halfW + 0.95;

  const positions: number[] = [];
  const colors: number[] = [];

  const red = new THREE.Color('#dc2626');
  const white = new THREE.Color('#f8fafc');

  const pushQuad = (
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    p3: THREE.Vector3,
    color: THREE.Color
  ) => {
    positions.push(
      p0.x, p0.y, p0.z,
      p1.x, p1.y, p1.z,
      p2.x, p2.y, p2.z,
      p1.x, p1.y, p1.z,
      p3.x, p3.y, p3.z,
      p2.x, p2.y, p2.z
    );
    for (let k = 0; k < 6; k++) {
      colors.push(color.r, color.g, color.b);
    }
  };

  for (const side of [-1, 1] as const) {
    for (let i = 0; i < n; i++) {
      const s0 = samples[i];
      const s1 = samples[(i + 1) % n];
      const col = i % 2 === 0 ? red : white;

      const inner0 = s0.point
        .clone()
        .addScaledVector(s0.right, side * innerOffset)
        .addScaledVector(s0.up, 0.04);
      const outer0 = s0.point
        .clone()
        .addScaledVector(s0.right, side * outerOffset)
        .addScaledVector(s0.up, 0.11);

      const inner1 = s1.point
        .clone()
        .addScaledVector(s1.right, side * innerOffset)
        .addScaledVector(s1.up, 0.04);
      const outer1 = s1.point
        .clone()
        .addScaledVector(s1.right, side * outerOffset)
        .addScaledVector(s1.up, 0.11);

      if (side === 1) {
        pushQuad(inner0, outer0, inner1, outer1, col);
      } else {
        pushQuad(outer0, inner0, outer1, inner1, col);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds drivable off-road shoulder & roadbed embankment skirt with UVs for Dirt PBR mapping.
 */
function buildShoulderAndSkirtGeometry(track: TrackRuntimeData): THREE.BufferGeometry {
  const { samples, roadWidth, wallOffset, length } = track;
  const n = samples.length;
  const innerOff = roadWidth * 0.5 + 0.85;
  const outerOff = wallOffset + 1.2;
  const uvRepeatV = Math.round(length / 8);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let vOffset = 0;

  for (const side of [-1, 1] as const) {
    // Top shoulder strip from kerb to barrier
    for (let i = 0; i <= n; i++) {
      const s = samples[i % n];
      const v = (i / n) * uvRepeatV;
      const pInner = s.point
        .clone()
        .addScaledVector(s.right, side * innerOff)
        .addScaledVector(s.up, -0.02);
      const pOuter = s.point
        .clone()
        .addScaledVector(s.right, side * outerOff)
        .addScaledVector(s.up, -0.06);

      if (side === 1) {
        positions.push(pInner.x, pInner.y, pInner.z, pOuter.x, pOuter.y, pOuter.z);
        uvs.push(0, v, 0.8, v);
      } else {
        positions.push(pOuter.x, pOuter.y, pOuter.z, pInner.x, pInner.y, pInner.z);
        uvs.push(0.8, v, 0, v);
      }
    }

    for (let i = 0; i < n; i++) {
      const a = vOffset + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    vOffset += (n + 1) * 2;

    // Sloped embankment skirt down to terrain level
    for (let i = 0; i <= n; i++) {
      const s = samples[i % n];
      const v = (i / n) * uvRepeatV;
      const pTop = s.point
        .clone()
        .addScaledVector(s.right, side * outerOff)
        .addScaledVector(s.up, -0.06);
      const skirtDrop = Math.max(2.2, s.point.y + 2.4);
      const pBot = s.point
        .clone()
        .addScaledVector(s.right, side * (outerOff + 3.2))
        .add(new THREE.Vector3(0, -skirtDrop, 0));

      if (side === 1) {
        positions.push(pTop.x, pTop.y, pTop.z, pBot.x, pBot.y, pBot.z);
        uvs.push(0.8, v, 1.8, v);
      } else {
        positions.push(pBot.x, pBot.y, pBot.z, pTop.x, pTop.y, pTop.z);
        uvs.push(1.8, v, 0.8, v);
      }
    }

    for (let i = 0; i < n; i++) {
      const a = vOffset + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    vOffset += (n + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds continuous outer guardrails at +-wallOffset with alternating red/white safety stripes.
 */
function buildGuardrailGeometry(track: TrackRuntimeData): THREE.BufferGeometry {
  const { samples, wallOffset } = track;
  const n = samples.length;
  const railBottom = 0.45;
  const railTop = 1.05;

  const positions: number[] = [];
  const colors: number[] = [];

  const stripeA = new THREE.Color('#e2e8f0');
  const stripeB = new THREE.Color('#dc2626');

  const pushDoubleSidedQuad = (
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    p3: THREE.Vector3,
    col: THREE.Color
  ) => {
    positions.push(
      p0.x, p0.y, p0.z,
      p1.x, p1.y, p1.z,
      p2.x, p2.y, p2.z,
      p1.x, p1.y, p1.z,
      p3.x, p3.y, p3.z,
      p2.x, p2.y, p2.z
    );
    for (let k = 0; k < 6; k++) {
      colors.push(col.r, col.g, col.b);
    }
  };

  for (const side of [-1, 1] as const) {
    for (let i = 0; i < n; i++) {
      const s0 = samples[i];
      const s1 = samples[(i + 1) % n];
      const col = Math.floor(i / 2) % 2 === 0 ? stripeA : stripeB;

      const b0 = s0.point
        .clone()
        .addScaledVector(s0.right, side * wallOffset)
        .addScaledVector(s0.up, railBottom);
      const t0 = s0.point
        .clone()
        .addScaledVector(s0.right, side * wallOffset)
        .addScaledVector(s0.up, railTop);
      const b1 = s1.point
        .clone()
        .addScaledVector(s1.right, side * wallOffset)
        .addScaledVector(s1.up, railBottom);
      const t1 = s1.point
        .clone()
        .addScaledVector(s1.right, side * wallOffset)
        .addScaledVector(s1.up, railTop);

      pushDoubleSidedQuad(b0, t0, b1, t1, col);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the checkered start/finish line strip at t=0.
 */
function buildStartLineGeometry(track: TrackRuntimeData): THREE.BufferGeometry {
  const halfW = track.roadWidth * 0.5 - 0.15;
  const s = track.samples[0];
  const halfLen = 2.1;

  const pBack = s.point.clone().addScaledVector(s.tangent, -halfLen).addScaledVector(s.up, 0.035);
  const pFront = s.point.clone().addScaledVector(s.tangent, halfLen).addScaledVector(s.up, 0.035);

  const bl = pBack.clone().addScaledVector(s.right, -halfW);
  const br = pBack.clone().addScaledVector(s.right, halfW);
  const fl = pFront.clone().addScaledVector(s.right, -halfW);
  const fr = pFront.clone().addScaledVector(s.right, halfW);

  const positions = new Float32Array([
    bl.x, bl.y, bl.z,
    br.x, br.y, br.z,
    fl.x, fl.y, fl.z,
    fr.x, fr.y, fr.z,
  ]);
  const normals = new Float32Array([
    s.up.x, s.up.y, s.up.z,
    s.up.x, s.up.y, s.up.z,
    s.up.x, s.up.y, s.up.z,
    s.up.x, s.up.y, s.up.z,
  ]);
  const uvs = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
  const indices = [0, 1, 2, 1, 3, 2];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function nearestTrackDistanceAndY(samples: TrackSample[], x: number, z: number) {
  let minDistSq = Infinity;
  let nearestY = 0;
  for (let i = 0; i < samples.length; i += 2) {
    const p = samples[i].point;
    const dx = x - p.x;
    const dz = z - p.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < minDistSq) {
      minDistSq = dSq;
      nearestY = p.y;
    }
  }
  return { dist: Math.sqrt(minDistSq), nearestY };
}

/**
 * Builds sculpted terrain with scaled UVs for tiled Dirt PBR micro-detail + track vertex colors.
 */
function buildTerrainGeometry(track: TrackRuntimeData, trackId: TrackId): THREE.BufferGeometry {
  const cx = (track.bounds.minX + track.bounds.maxX) * 0.5;
  const cz = (track.bounds.minZ + track.bounds.maxZ) * 0.5;

  const size = 960;
  const segments = 96;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const c = new THREE.Color();

  const clearRadius = track.wallOffset + 12;

  for (let i = 0; i < posAttr.count; i++) {
    const wx = posAttr.getX(i) + cx;
    const wz = posAttr.getZ(i) + cz;
    posAttr.setX(i, wx);
    posAttr.setZ(i, wz);

    // Tile dirt PBR UVs across terrain (every ~14m)
    uvAttr.setXY(i, wx / 14, wz / 14);

    const { dist, nearestY } = nearestTrackDistanceAndY(track.samples, wx, wz);
    const blend = THREE.MathUtils.smoothstep(dist, clearRadius, clearRadius + 48);

    const wave1 = Math.sin(wx * 0.016) * Math.cos(wz * 0.015);
    const wave2 = Math.sin(wx * 0.038 + wz * 0.025);

    let y = -0.45;

    if (trackId === 'gapura_kota') {
      const outerHills = (wave1 * 7 + wave2 * 3 + 5) * blend;
      y = -0.42 + outerHills;
      if (dist < clearRadius + 16) {
        c.set('#6b9454');
      } else if (y > 4) {
        c.set('#4d7c1e');
      } else {
        c.set('#5e8f48');
      }
    } else if (trackId === 'pantai_dewata') {
      const dropToSea = THREE.MathUtils.smoothstep(dist, clearRadius + 12, clearRadius + 85);
      const dune = (wave1 * 2.2 + wave2 * 1.1) * blend * (1 - dropToSea);
      y = -0.45 + dune - dropToSea * 4.5;

      if (y < -1.5) {
        c.set('#148ea8');
      } else if (y < -0.6) {
        c.set('#e0c285');
      } else {
        c.set('#f7dfb0');
      }
    } else {
      const terraceRaw = (wave1 * 18 + wave2 * 7 + 14) * blend;
      const terraced = Math.floor(terraceRaw / 2.2) * 2.2 + (terraceRaw % 2.2) * 0.35;
      const trackValleyFloor = nearestY - 0.55;
      y = THREE.MathUtils.lerp(Math.min(-0.4, trackValleyFloor), Math.max(-2, terraced), blend);

      if (dist < clearRadius + 6) {
        y = Math.min(y, nearestY - 0.55);
      }

      if (y > 14) {
        c.set('#1e6b3a');
      } else if (y > 6) {
        c.set('#22994b');
      } else if (wave2 > 0.15) {
        c.set('#38d46c');
      } else {
        c.set('#25b557');
      }
    }

    posAttr.setY(i, y);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Interpolates a banked track sample (point, tangent, right, up) at parameter t
 * and builds a proper right-handed basis (+X = right, +Y = up, -Z = tangent)
 * so road-hugging geometry never twists or flips on banked turns.
 */
function sampleBankedTrackFrame(track: TrackRuntimeData, t: number) {
  const { samples } = track;
  const n = samples.length;
  const wrappedT = ((t % 1) + 1) % 1;
  const fIdx = wrappedT * n;
  const i0 = Math.floor(fIdx) % n;
  const i1 = (i0 + 1) % n;
  const alpha = fIdx - Math.floor(fIdx);

  const s0 = samples[i0];
  const s1 = samples[i1];

  const point = s0.point.clone().lerp(s1.point, alpha);
  const tangent = s0.tangent.clone().lerp(s1.tangent, alpha).normalize();
  const up = s0.up.clone().lerp(s1.up, alpha).normalize();
  const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
  up.crossVectors(right, tangent).normalize();

  const negTangent = tangent.clone().negate();
  const basis = new THREE.Matrix4().makeBasis(right, up, negTangent);
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(basis);

  return { point, tangent, right, up, quaternion };
}

/**
 * Instanced guardrail support posts along both edges of the track, aligned to banked surface up.
 */
function GuardrailPosts({ track }: { track: TrackRuntimeData }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const transforms = useMemo(() => {
    const list: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const basis = new THREE.Matrix4();
    const negTangent = new THREE.Vector3();
    const step = 2;

    for (const side of [-1, 1] as const) {
      for (let i = 0; i < track.samples.length; i += step) {
        const s = track.samples[i];
        const pos = s.point
          .clone()
          .addScaledVector(s.right, side * (track.wallOffset + 0.12))
          .addScaledVector(s.up, 0.55);
        dummy.position.copy(pos);
        negTangent.copy(s.tangent).negate();
        basis.makeBasis(s.right, s.up, negTangent);
        dummy.quaternion.setFromRotationMatrix(basis);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        list.push(dummy.matrix.clone());
      }
    }
    return list;
  }, [track]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    transforms.forEach((mat, idx) => mesh.setMatrixAt(idx, mat));
    mesh.instanceMatrix.needsUpdate = true;
  }, [transforms]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, transforms.length]}
      castShadow
      receiveShadow
    >
      <cylinderGeometry args={[0.08, 0.1, 1.25, 6]} />
      <meshStandardMaterial color="#475569" roughness={0.55} metalness={0.5} />
    </instancedMesh>
  );
}

/**
 * Animated neon Boost Pads placed accurately on the road surface.
 */
function BoostPads({ track }: { track: TrackRuntimeData }) {
  const boostTex = useMemo(() => createBoostPadTexture(), []);

  useEffect(() => {
    return () => {
      boostTex.dispose();
    };
  }, [boostTex]);

  useFrame((_, delta) => {
    boostTex.offset.y = (boostTex.offset.y - delta * 2.4) % 1;
  });

  const padTransforms = useMemo(() => {
    const halfW = track.roadWidth * 0.5;

    return track.boostPads.map((pad, idx) => {
      const { point, right, up, quaternion } = sampleBankedTrackFrame(track, pad.t);

      const pos = point
        .clone()
        .addScaledVector(right, pad.lateralOffset * halfW)
        .addScaledVector(up, 0.055);

      return { id: idx, position: pos, quaternion };
    });
  }, [track]);

  return (
    <group>
      {padTransforms.map((p) => (
        <group key={p.id} position={p.position} quaternion={p.quaternion}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[3.4, 7.2]} />
            <meshStandardMaterial
              map={boostTex}
              emissiveMap={boostTex}
              emissive="#ffffff"
              emissiveIntensity={1.65}
              roughness={0.25}
              metalness={0.2}
              toneMapped={false}
              polygonOffset
              polygonOffsetFactor={-2}
            />
          </mesh>
          <mesh position={[-1.78, 0.04, 0]}>
            <boxGeometry args={[0.14, 0.08, 7.3]} />
            <meshStandardMaterial
              color="#22d3ee"
              emissive="#22d3ee"
              emissiveIntensity={1.8}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[1.78, 0.04, 0]}>
            <boxGeometry args={[0.14, 0.08, 7.3]} />
            <meshStandardMaterial
              color="#fbbf24"
              emissive="#f59e0b"
              emissiveIntensity={1.8}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * Animated shimmering tropical ocean for Pantai Dewata.
 */
function TropicalOcean({ cx, cz }: { cx: number; cz: number }) {
  const matRef = useRef<THREE.MeshStandardMaterial>(null);

  const waterTex = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, '#0284c7');
    grad.addColorStop(0.5, '#06b6d4');
    grad.addColorStop(1, '#0284c7');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(224, 242, 254, 0.35)';
    ctx.lineWidth = 3;
    for (let y = 16; y < 256; y += 32) {
      ctx.beginPath();
      for (let x = 0; x <= 256; x += 16) {
        const wy = y + Math.sin((x / 256) * Math.PI * 4) * 5;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(36, 36);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  useEffect(() => {
    return () => waterTex.dispose();
  }, [waterTex]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    waterTex.offset.x = (t * 0.03) % 1;
    waterTex.offset.y = (t * 0.02) % 1;
    if (matRef.current) {
      matRef.current.emissiveIntensity = 0.14 + Math.sin(t * 1.6) * 0.04;
    }
  });

  return (
    <mesh position={[cx, -1.6, cz]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[1800, 1800]} />
      <meshStandardMaterial
        ref={matRef}
        map={waterTex}
        color="#38bdf8"
        emissive="#0369a1"
        emissiveIntensity={0.15}
        roughness={0.18}
        metalness={0.35}
      />
    </mesh>
  );
}

/**
 * Real-time Planar Reflection wet puddle strips along the flat start/finish straight (t=0, y===0).
 * Rendered ONLY when weather === 'hujan'.
 */
function WetPlanarReflections({
  track,
  quality,
}: {
  track: TrackRuntimeData;
  quality: QualityPreset;
}) {
  const s = track.samples[0];
  const yaw = Math.atan2(s.tangent.x, s.tangent.z);
  const stripWidth = track.roadWidth - 1.2;

  return (
    <group position={[s.point.x, 0.03, s.point.z]} rotation={[0, yaw, 0]}>
      {/* Primary wet straight planar reflection sheet */}
      <mesh position={[0, 0, -6]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[stripWidth, 68]} />
        {quality === 'high' ? (
          <MeshReflectorMaterial
            mirror={0.75}
            blur={[300, 80]}
            resolution={512}
            mixBlur={0.85}
            mixStrength={1.6}
            roughness={0.25}
            depthScale={0.4}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.4}
            color="#3b4d63"
            metalness={0.25}
            transparent
            opacity={0.42}
          />
        ) : (
          <meshStandardMaterial
            color="#3b4d63"
            roughness={0.12}
            metalness={0.65}
            transparent
            opacity={0.34}
          />
        )}
      </mesh>
    </group>
  );
}

export const TrackScene: React.FC<{ trackId: TrackId }> = ({ trackId }) => {
  const track = useMemo(() => getTrackData(trackId), [trackId]);
  const weather = useGameStore((s) => s.weather);
  const quality = useGameStore((s) => s.quality);
  const isWet = weather === 'hujan';

  const asphaltPbr = useMemo(() => getWornAsphaltPbr(), []);
  const wetAsphaltPbr = useMemo(() => getWetAsphaltPbr(), []);
  const dirtPbr = useMemo(() => getDirtPbr(), []);
  const checkeredTex = useMemo(() => createCheckeredTexture(), []);

  const { roadGeo, kerbGeo, shoulderGeo, guardrailGeo, startLineGeo, terrainGeo } = useMemo(() => {
    return {
      roadGeo: buildRoadRibbonGeometry(track),
      kerbGeo: buildKerbGeometry(track),
      shoulderGeo: buildShoulderAndSkirtGeometry(track),
      guardrailGeo: buildGuardrailGeometry(track),
      startLineGeo: buildStartLineGeometry(track),
      terrainGeo: buildTerrainGeometry(track, trackId),
    };
  }, [track, trackId]);

  useEffect(() => {
    return () => {
      roadGeo.dispose();
      kerbGeo.dispose();
      shoulderGeo.dispose();
      guardrailGeo.dispose();
      startLineGeo.dispose();
      terrainGeo.dispose();
    };
  }, [roadGeo, kerbGeo, shoulderGeo, guardrailGeo, startLineGeo, terrainGeo]);

  useEffect(() => {
    return () => {
      checkeredTex.dispose();
    };
  }, [checkeredTex]);

  const shoulderTint = isWet
    ? trackId === 'pantai_dewata'
      ? '#b89b6a'
      : trackId === 'puncak_teh'
        ? '#45592e'
        : '#6b5642'
    : trackId === 'pantai_dewata'
      ? '#f3d8a3'
      : trackId === 'puncak_teh'
        ? '#738c4f'
        : '#a18668';

  const cx = (track.bounds.minX + track.bounds.maxX) * 0.5;
  const cz = (track.bounds.minZ + track.bounds.maxZ) * 0.5;

  return (
    <group name="track-scene">
      {/* Main Road Surface: Rain-slicked wet clearcoat physical material in hujan, dry worn asphalt otherwise */}
      <mesh geometry={roadGeo} receiveShadow>
        {isWet ? (
          <meshPhysicalMaterial
            key="wet-road"
            map={wetAsphaltPbr.map}
            bumpMap={wetAsphaltPbr.bumpMap}
            bumpScale={0.04}
            roughnessMap={wetAsphaltPbr.roughnessMap}
            roughness={0.9}
            metalness={0.12}
            clearcoat={0.85}
            clearcoatRoughness={0.12}
            envMapIntensity={1.6}
          />
        ) : (
          <meshStandardMaterial
            key="dry-road"
            map={asphaltPbr.map}
            bumpMap={asphaltPbr.bumpMap}
            bumpScale={0.055}
            roughnessMap={asphaltPbr.roughnessMap}
            roughness={1}
            metalness={0.05}
          />
        )}
      </mesh>

      {/* Planar Reflection Puddle Strip on Start Straight when Raining */}
      {isWet && <WetPlanarReflections track={track} quality={quality} />}

      {/* Checkered Start / Finish Line */}
      <mesh geometry={startLineGeo} receiveShadow>
        <meshStandardMaterial
          map={checkeredTex}
          roughness={isWet ? 0.25 : 0.55}
          metalness={isWet ? 0.15 : 0.05}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      {/* Alternating Red-White Indonesian Racing Kerbs */}
      <mesh geometry={kerbGeo} receiveShadow castShadow>
        <meshStandardMaterial vertexColors roughness={isWet ? 0.32 : 0.62} metalness={0.08} />
      </mesh>

      {/* Off-road Dirt Shoulder & Embankment with full Dirt PBR maps */}
      <mesh geometry={shoulderGeo} receiveShadow>
        <meshStandardMaterial
          color={shoulderTint}
          map={dirtPbr.map}
          bumpMap={dirtPbr.bumpMap}
          bumpScale={0.08}
          roughnessMap={dirtPbr.roughnessMap}
          roughness={isWet ? 0.62 : 1}
          metalness={isWet ? 0.08 : 0.02}
        />
      </mesh>

      {/* Continuous Outer Guardrails at wallOffset */}
      <mesh geometry={guardrailGeo} castShadow receiveShadow>
        <meshStandardMaterial
          vertexColors
          roughness={isWet ? 0.28 : 0.45}
          metalness={0.35}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Guardrail Support Posts */}
      <GuardrailPosts track={track} />

      {/* Animated Glowing Neon Boost Pads */}
      <BoostPads track={track} />

      {/* Surrounding Track-Specific Terrain with Dirt PBR micro-detail */}
      <mesh geometry={terrainGeo} receiveShadow>
        <meshStandardMaterial
          vertexColors
          map={dirtPbr.map}
          bumpMap={dirtPbr.bumpMap}
          bumpScale={0.12}
          roughnessMap={dirtPbr.roughnessMap}
          roughness={isWet ? 0.72 : 1}
          metalness={0.02}
        />
      </mesh>

      {/* Tropical Ocean for Pantai Dewata */}
      {trackId === 'pantai_dewata' && <TropicalOcean cx={cx} cz={cz} />}
    </group>
  );
};

export default TrackScene;
