import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { TrackId } from '../types/game';
import { liveRaceData, useGameStore } from '../store/gameStore';
import { getTrackData, TrackRuntimeData } from '../tracks/trackMath';
import { audioEngine } from './AudioEngine';

interface BankedFrame {
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

/**
 * Interpolates the banked track frame (point, tangent, right, up) from track.samples
 * and constructs a proper right-handed rotation quaternion where:
 *   +X = right (banked)
 *   +Y = up (banked surface normal)
 *   -Z = tangent (forward along track)
 */
function sampleBankedFrame(track: TrackRuntimeData, t: number): BankedFrame {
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
 * Procedural red-gold Indonesian launch ramp deck texture with glowing neon chevrons.
 */
function createRampDeckTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Rich Indonesian crimson-red metallic base
  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#7f1d1d');
  bg.addColorStop(0.5, '#991b1b');
  bg.addColorStop(1, '#450a0a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 512);

  // Subtle grip tread lines
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  for (let y = 0; y < 512; y += 16) {
    ctx.fillRect(20, y, 216, 4);
  }

  // Gold side trim borders
  ctx.fillStyle = '#facc15';
  ctx.fillRect(6, 0, 14, 512);
  ctx.fillRect(236, 0, 14, 512);

  // Glowing neon chevron arrows pointing toward top of canvas (local -Z = forward)
  const drawChevron = (yCenter: number, fill: string, glow: string) => {
    ctx.save();
    ctx.shadowColor = glow;
    ctx.shadowBlur = 24;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(128, yCenter - 58);
    ctx.lineTo(214, yCenter + 18);
    ctx.lineTo(188, yCenter + 50);
    ctx.lineTo(128, yCenter - 4);
    ctx.lineTo(68, yCenter + 50);
    ctx.lineTo(42, yCenter + 18);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawChevron(96, '#fde047', '#f59e0b');
  drawChevron(256, '#38bdf8', '#22d3ee');
  drawChevron(416, '#fde047', '#f59e0b');

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Procedural classic Indonesian yellow-black diagonal striped Polisi Tidur texture.
 * Note: On a horizontal CylinderGeometry, V runs along the road width and U wraps over the bump arc.
 */
function createPolisiTidurTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 128, 512);

  // Bold diagonal yellow warning stripes repeating along V (road width)
  ctx.fillStyle = '#facc15';
  const stripeH = 38;
  for (let y = -128; y < 640; y += stripeH * 2) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + 36);
    ctx.lineTo(128, y + 36 + stripeH);
    ctx.lineTo(0, y + stripeH);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle tire scuff marks over the crest (center of U)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.fillRect(40, 0, 48, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Procedural glossy dark-brown organic mud puddle texture with alpha silhouette & splatters.
 */
function createMudPuddleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 512, 512);

  // Draw organic multi-lobed puddle silhouette
  const drawOrganicBlob = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    seed: number
  ) => {
    ctx.beginPath();
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const wobble =
        1 +
        0.14 * Math.sin(a * 3 + seed) +
        0.09 * Math.cos(a * 5 - seed * 1.3) +
        0.05 * Math.sin(a * 7 + seed * 0.7);
      const px = cx + Math.cos(a) * rx * wobble;
      const py = cy + Math.sin(a) * ry * wobble;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  // Outer damp mud rim
  drawOrganicBlob(256, 256, 195, 210, 1.2);
  const outerGrad = ctx.createRadialGradient(256, 256, 40, 256, 256, 225);
  outerGrad.addColorStop(0, 'rgba(54, 30, 12, 0.96)');
  outerGrad.addColorStop(0.68, 'rgba(71, 41, 18, 0.92)');
  outerGrad.addColorStop(0.88, 'rgba(92, 56, 26, 0.65)');
  outerGrad.addColorStop(1, 'rgba(92, 56, 26, 0)');
  ctx.fillStyle = outerGrad;
  ctx.fill();

  // Deep glossy inner mud pool
  drawOrganicBlob(248, 250, 138, 152, 2.7);
  const innerGrad = ctx.createRadialGradient(240, 236, 12, 256, 256, 160);
  innerGrad.addColorStop(0, 'rgba(34, 18, 7, 0.98)');
  innerGrad.addColorStop(0.7, 'rgba(48, 26, 11, 0.94)');
  innerGrad.addColorStop(1, 'rgba(66, 38, 16, 0.15)');
  ctx.fillStyle = innerGrad;
  ctx.fill();

  // Subtle glossy highlight rings & mud ripples
  ctx.strokeStyle = 'rgba(138, 92, 50, 0.25)';
  ctx.lineWidth = 4;
  drawOrganicBlob(246, 246, 105, 116, 2.7);
  ctx.stroke();

  // Scattered mud splatter droplets around puddle edges
  const splatters = [
    [95, 130, 14],
    [418, 155, 18],
    [110, 392, 16],
    [402, 375, 13],
    [258, 52, 11],
    [244, 456, 15],
    [68, 262, 12],
    [442, 270, 10],
    [155, 85, 9],
    [360, 425, 11],
  ];
  for (const [sx, sy, sr] of splatters) {
    ctx.fillStyle = 'rgba(66, 38, 16, 0.82)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, sr * 1.25, sr * 0.85, sx * 0.02, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds the solid wedge chassis (left wall, right wall, back wall) for a Jump Ramp.
 * Entry is at +Z (y=0.02), launch lip is at -Z (y=height).
 */
function buildRampWedgeBodyGeometry(
  width: number,
  length: number,
  height: number
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hl = length * 0.5;
  const y0 = 0.0;

  // 6 vertices of the triangular prism wedge
  const vFL = [-hw, y0, hl]; // front-left (entry)
  const vFR = [hw, y0, hl]; // front-right (entry)
  const vBL = [-hw, y0, -hl]; // back-left bottom (exit)
  const vBR = [hw, y0, -hl]; // back-right bottom (exit)
  const vTL = [-hw, height, -hl]; // back-left top (launch lip)
  const vTR = [hw, height, -hl]; // back-right top (launch lip)

  const positions = new Float32Array([
    // Left side wall (normal -X)
    ...vFL, ...vTL, ...vBL,
    // Right side wall (normal +X)
    ...vFR, ...vBR, ...vTR,
    // Back vertical wall (normal -Z)
    ...vBL, ...vTL, ...vTR,
    ...vBL, ...vTR, ...vBR,
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

interface RampRuntime {
  id: string;
  width: number;
  length: number;
  height: number;
  launchSpeed: number;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  right: THREE.Vector3;
  tangent: THREE.Vector3;
  deckSlopeLen: number;
  deckAngle: number;
}

interface BumpRuntime {
  id: string;
  width: number;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  right: THREE.Vector3;
  tangent: THREE.Vector3;
}

interface ConeRuntime {
  id: string;
  basePos: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  hit: boolean;
  timer: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
}

interface MudRuntime {
  id: string;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  right: THREE.Vector3;
  tangent: THREE.Vector3;
  radiusX: number;
  radiusZ: number;
}

export const TrackObstacles: React.FC<{ trackId: TrackId }> = ({ trackId }) => {
  const track = useMemo(() => getTrackData(trackId), [trackId]);
  const raceId = useGameStore((s) => s.raceId);

  const rampDeckTex = useMemo(() => createRampDeckTexture(), []);
  const polisiTidurTex = useMemo(() => createPolisiTidurTexture(), []);
  const mudTex = useMemo(() => createMudPuddleTexture(), []);

  useEffect(() => {
    return () => {
      rampDeckTex.dispose();
      polisiTidurTex.dispose();
      mudTex.dispose();
    };
  }, [rampDeckTex, polisiTidurTex, mudTex]);

  // Precompute banked transforms for all 4 interactive track features
  const { ramps, bumps, initialCones, muds } = useMemo(() => {
    const halfW = track.roadWidth * 0.5;

    const rampList: RampRuntime[] = track.ramps.map((r) => {
      const frame = sampleBankedFrame(track, r.t);
      const pos = frame.point
        .clone()
        .addScaledVector(frame.right, r.lateralOffset * halfW)
        .addScaledVector(frame.up, 0.08);
      const height = 1.12;
      const deckSlopeLen = Math.hypot(r.length, height);
      const deckAngle = Math.atan2(height, r.length);
      return {
        id: r.id,
        width: r.width,
        length: r.length,
        height,
        launchSpeed: r.launchSpeed,
        position: pos,
        quaternion: frame.quaternion,
        right: frame.right,
        tangent: frame.tangent,
        deckSlopeLen,
        deckAngle,
      };
    });

    const bumpList: BumpRuntime[] = [];
    const coneList: ConeRuntime[] = [];
    const mudList: MudRuntime[] = [];

    for (const obs of track.obstacles) {
      const frame = sampleBankedFrame(track, obs.t);
      const pos = frame.point
        .clone()
        .addScaledVector(frame.right, obs.lateralOffset * halfW);

      if (obs.type === 'polisi_tidur') {
        bumpList.push({
          id: obs.id,
          width: track.roadWidth - 0.55,
          position: pos.clone().addScaledVector(frame.up, 0.08),
          quaternion: frame.quaternion,
          right: frame.right,
          tangent: frame.tangent,
        });
      } else if (obs.type === 'cone_barikade') {
        coneList.push({
          id: obs.id,
          basePos: pos.clone().addScaledVector(frame.up, 0.08),
          baseQuat: frame.quaternion.clone(),
          hit: false,
          timer: 0,
          pos: pos.clone().addScaledVector(frame.up, 0.08),
          vel: new THREE.Vector3(),
          rot: new THREE.Euler(),
          angVel: new THREE.Vector3(),
        });
      } else if (obs.type === 'lumpur') {
        mudList.push({
          id: obs.id,
          position: pos.clone().addScaledVector(frame.up, 0.085),
          quaternion: frame.quaternion,
          right: frame.right,
          tangent: frame.tangent,
          radiusX: 2.35,
          radiusZ: 3.15,
        });
      }
    }

    return { ramps: rampList, bumps: bumpList, initialCones: coneList, muds: mudList };
  }, [track]);

  // Prebuild wedge geometries for each ramp and dispose on track change/unmount
  const rampWedgeGeos = useMemo(() => {
    return ramps.map((r) => buildRampWedgeBodyGeometry(r.width, r.length, r.height));
  }, [ramps]);

  useEffect(() => {
    return () => {
      rampWedgeGeos.forEach((g) => g.dispose());
    };
  }, [rampWedgeGeos]);

  // Mutable runtime refs for zero-allocation 60fps interaction loop
  const coneStatesRef = useRef<ConeRuntime[]>([]);
  const coneGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const rampCooldownRef = useRef(0);
  const bumpCooldownRef = useRef(0);
  const coneNotifCooldownRef = useRef(0);

  // Sync cone states when track changes or a new race begins
  useEffect(() => {
    coneStatesRef.current = initialCones.map((c) => ({
      ...c,
      basePos: c.basePos.clone(),
      baseQuat: c.baseQuat.clone(),
      pos: c.basePos.clone(),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
      angVel: new THREE.Vector3(),
      hit: false,
      timer: 0,
    }));
    rampCooldownRef.current = 0;
    bumpCooldownRef.current = 0;
    coneNotifCooldownRef.current = 0;
    liveRaceData.inMud = false;

    // Reset visual transforms immediately
    coneStatesRef.current.forEach((c, idx) => {
      const grp = coneGroupRefs.current[idx];
      if (grp) {
        grp.position.copy(c.basePos);
        grp.quaternion.copy(c.baseQuat);
        grp.scale.setScalar(1);
      }
    });
  }, [initialCones, raceId]);

  useEffect(() => {
    return () => {
      liveRaceData.inMud = false;
    };
  }, []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);

    // Animate glowing ramp launch chevrons forward
    rampDeckTex.offset.y = (rampDeckTex.offset.y - dt * 2.6) % 1;

    // Tick cooldown timers
    if (rampCooldownRef.current > 0) rampCooldownRef.current = Math.max(0, rampCooldownRef.current - dt);
    if (bumpCooldownRef.current > 0) bumpCooldownRef.current = Math.max(0, bumpCooldownRef.current - dt);
    if (coneNotifCooldownRef.current > 0) {
      coneNotifCooldownRef.current = Math.max(0, coneNotifCooldownRef.current - dt);
    }

    const phase = useGameStore.getState().phase;
    const pPos = liveRaceData.playerPos;
    const pSpeed = liveRaceData.playerSpeed;
    const isRacing = phase === 'racing';

    // 1. Jump Ramps interaction (speed > 14, 1.5s cooldown)
    if (isRacing && pSpeed > 14 && !liveRaceData.playerAirborne && rampCooldownRef.current <= 0) {
      for (let i = 0; i < ramps.length; i++) {
        const r = ramps[i];
        const dx = pPos.x - r.position.x;
        const dy = pPos.y - r.position.y;
        const dz = pPos.z - r.position.z;
        if (Math.abs(dy) > 2.8) continue;

        const localRight = dx * r.right.x + dy * r.right.y + dz * r.right.z;
        const localForward = dx * r.tangent.x + dy * r.tangent.y + dz * r.tangent.z;

        if (
          Math.abs(localRight) <= r.width * 0.5 + 0.85 &&
          localForward >= -r.length * 0.35 &&
          localForward <= r.length * 0.55
        ) {
          liveRaceData.pendingJump = r.launchSpeed;
          rampCooldownRef.current = 1.5;
          audioEngine.playBoost();
          useGameStore.getState().showNotification('AIRTIME JUMP!', '#fbbf24');
          break;
        }
      }
    }

    // 2. Polisi Tidur interaction (speed > 12, 0.8s cooldown)
    if (isRacing && pSpeed > 12 && !liveRaceData.playerAirborne && bumpCooldownRef.current <= 0) {
      for (let i = 0; i < bumps.length; i++) {
        const b = bumps[i];
        const dx = pPos.x - b.position.x;
        const dy = pPos.y - b.position.y;
        const dz = pPos.z - b.position.z;
        if (Math.abs(dy) > 2.2) continue;

        const localRight = dx * b.right.x + dy * b.right.y + dz * b.right.z;
        const localForward = dx * b.tangent.x + dy * b.tangent.y + dz * b.tangent.z;

        if (Math.abs(localRight) <= b.width * 0.52 && Math.abs(localForward) <= 0.95) {
          liveRaceData.pendingBump = 4.2;
          bumpCooldownRef.current = 0.8;
          break;
        }
      }
    }

    // 3. Kerucut Proyek / Barikade dynamic hit, flight, spin, gravity & 8s respawn
    const cones = coneStatesRef.current;
    for (let i = 0; i < cones.length; i++) {
      const c = cones[i];
      const grp = coneGroupRefs.current[i];

      if (!c.hit) {
        if (isRacing) {
          const dx = pPos.x - c.basePos.x;
          const dy = pPos.y - c.basePos.y;
          const dz = pPos.z - c.basePos.z;
          const distSq = dx * dx + dy * dy + dz * dz;

          if (distSq < 2.1 * 2.1) {
            c.hit = true;
            c.timer = 0;
            c.pos.copy(c.basePos);
            c.rot.setFromQuaternion(c.baseQuat);

            // Launch cone dynamically in player's travel direction + upward pop + scatter
            const fwdX = Math.sin(liveRaceData.playerRotY);
            const fwdZ = Math.cos(liveRaceData.playerRotY);
            const launchMag = Math.max(12, pSpeed * 0.95);
            const scatter = (i % 2 === 0 ? 1 : -1) * (3.5 + Math.random() * 2.5);

            c.vel.set(
              fwdX * launchMag + fwdZ * scatter,
              7.8 + Math.random() * 3.2,
              fwdZ * launchMag - fwdX * scatter
            );
            c.angVel.set(
              (Math.random() > 0.5 ? 1 : -1) * (8 + Math.random() * 6),
              (Math.random() - 0.5) * 10,
              (Math.random() > 0.5 ? 1 : -1) * (7 + Math.random() * 6)
            );

            if (coneNotifCooldownRef.current <= 0) {
              coneNotifCooldownRef.current = 0.7;
              useGameStore.getState().showNotification('NABRAK KERUCUT!', '#f97316');
            }
          }
        }
      } else {
        c.timer += dt;
        if (c.timer >= 8.0) {
          // Respawn cone cleanly back on the road
          c.hit = false;
          c.timer = 0;
          c.pos.copy(c.basePos);
          if (grp) {
            grp.position.copy(c.basePos);
            grp.quaternion.copy(c.baseQuat);
            grp.scale.setScalar(1);
          }
        } else {
          // Simulate flying & spinning with gravity + ground bounce
          c.vel.y -= 24 * dt;
          c.pos.x += c.vel.x * dt;
          c.pos.y += c.vel.y * dt;
          c.pos.z += c.vel.z * dt;

          const floorY = c.basePos.y - 0.02;
          if (c.pos.y < floorY) {
            c.pos.y = floorY;
            c.vel.y = Math.abs(c.vel.y) * 0.35;
            c.vel.x *= 0.72;
            c.vel.z *= 0.72;
            c.angVel.multiplyScalar(0.76);
          }

          c.rot.x += c.angVel.x * dt;
          c.rot.y += c.angVel.y * dt;
          c.rot.z += c.angVel.z * dt;

          if (grp) {
            grp.position.copy(c.pos);
            grp.rotation.copy(c.rot);
            // Smooth shrink-out right before respawn
            const fadeScale = c.timer > 7.4 ? Math.max(0.01, (8.0 - c.timer) / 0.6) : 1;
            grp.scale.setScalar(fadeScale);
          }
        }
      }
    }

    // 4. Genangan Lumpur mud puddle detection
    let inAnyMud = false;
    if (isRacing && !liveRaceData.playerAirborne) {
      for (let i = 0; i < muds.length; i++) {
        const m = muds[i];
        const dx = pPos.x - m.position.x;
        const dy = pPos.y - m.position.y;
        const dz = pPos.z - m.position.z;
        if (Math.abs(dy) > 2.2) continue;

        const localRight = dx * m.right.x + dy * m.right.y + dz * m.right.z;
        const localForward = dx * m.tangent.x + dy * m.tangent.y + dz * m.tangent.z;
        const normX = localRight / m.radiusX;
        const normZ = localForward / m.radiusZ;

        if (normX * normX + normZ * normZ <= 1.0) {
          inAnyMud = true;
          break;
        }
      }
    }
    liveRaceData.inMud = inAnyMud;
  });

  return (
    <group name="track-obstacles">
      {/* a) Jump Ramps: Angled red-gold Indonesian launch ramps with glowing neon chevrons */}
      {ramps.map((r, idx) => (
        <group key={r.id} position={r.position} quaternion={r.quaternion}>
          {/* Solid red-gold wedge body */}
          <mesh geometry={rampWedgeGeos[idx]} castShadow receiveShadow>
            <meshStandardMaterial color="#b91c1c" roughness={0.38} metalness={0.32} />
          </mesh>

          {/* Sloped glowing neon chevron launch deck */}
          <mesh
            position={[0, r.height * 0.5 + 0.015, 0]}
            rotation={[-Math.PI / 2 + r.deckAngle, 0, 0]}
            receiveShadow
          >
            <planeGeometry args={[r.width - 0.08, r.deckSlopeLen]} />
            <meshStandardMaterial
              map={rampDeckTex}
              emissiveMap={rampDeckTex}
              emissive="#ffffff"
              emissiveIntensity={1.45}
              roughness={0.28}
              metalness={0.18}
              toneMapped={false}
            />
          </mesh>

          {/* Glowing gold neon side edge rails following the ramp slope */}
          {([-1, 1] as const).map((side) => (
            <mesh
              key={side}
              position={[side * (r.width * 0.5 + 0.04), r.height * 0.5 + 0.05, 0]}
              rotation={[r.deckAngle, 0, 0]}
              castShadow
            >
              <boxGeometry args={[0.14, 0.14, r.deckSlopeLen + 0.08]} />
              <meshStandardMaterial
                color="#facc15"
                emissive="#f59e0b"
                emissiveIntensity={1.6}
                roughness={0.25}
                metalness={0.4}
                toneMapped={false}
              />
            </mesh>
          ))}

          {/* Launch lip beacon pylons */}
          {([-1, 1] as const).map((side) => (
            <mesh
              key={`lip-${side}`}
              position={[side * (r.width * 0.5 + 0.06), r.height + 0.22, -r.length * 0.5 + 0.08]}
            >
              <boxGeometry args={[0.16, 0.36, 0.16]} />
              <meshStandardMaterial
                color="#38bdf8"
                emissive="#22d3ee"
                emissiveIntensity={1.9}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>
      ))}

      {/* b) Polisi Tidur: Classic Indonesian yellow-black striped speed bumps */}
      {bumps.map((b) => (
        <group key={b.id} position={b.position} quaternion={b.quaternion}>
          {/* Rounded speed bump body spanning road width */}
          <mesh
            rotation={[0, 0, Math.PI / 2]}
            scale={[0.42, 1, 1.15]}
            castShadow
            receiveShadow
          >
            <cylinderGeometry args={[0.45, 0.45, b.width, 14, 1, false, 0, Math.PI]} />
            <meshStandardMaterial
              map={polisiTidurTex}
              roughness={0.62}
              metalness={0.08}
            />
          </mesh>

          {/* Subtle amber cat-eye reflector studs along leading edge */}
          {[-0.36, -0.18, 0, 0.18, 0.36].map((frac) => (
            <mesh
              key={frac}
              position={[frac * b.width, 0.06, 0.52]}
            >
              <boxGeometry args={[0.18, 0.06, 0.08]} />
              <meshStandardMaterial
                color="#fbbf24"
                emissive="#f59e0b"
                emissiveIntensity={1.3}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>
      ))}

      {/* c) Kerucut Proyek / Barikade: Bright orange-white striped traffic cones */}
      {initialCones.map((c, idx) => (
        <group
          key={c.id}
          ref={(el) => {
            coneGroupRefs.current[idx] = el;
          }}
          position={c.basePos}
          quaternion={c.baseQuat}
        >
          {/* Weighted dark rubber base */}
          <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.68, 0.08, 0.68]} />
            <meshStandardMaterial color="#1f2937" roughness={0.85} metalness={0.05} />
          </mesh>
          {/* Orange molded pedestal */}
          <mesh position={[0, 0.1, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.56, 0.05, 0.56]} />
            <meshStandardMaterial color="#f97316" roughness={0.45} metalness={0.05} />
          </mesh>
          {/* Main bright safety-orange cone */}
          <mesh position={[0, 0.56, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.075, 0.27, 0.92, 14]} />
            <meshStandardMaterial
              color="#ff5a1f"
              emissive="#ea580c"
              emissiveIntensity={0.18}
              roughness={0.38}
              metalness={0.05}
            />
          </mesh>
          {/* Upper reflective white collar */}
          <mesh position={[0, 0.74, 0]}>
            <cylinderGeometry args={[0.125, 0.165, 0.17, 14]} />
            <meshStandardMaterial
              color="#f8fafc"
              emissive="#ffffff"
              emissiveIntensity={0.55}
              roughness={0.22}
              metalness={0.15}
            />
          </mesh>
          {/* Lower reflective white collar */}
          <mesh position={[0, 0.44, 0]}>
            <cylinderGeometry args={[0.185, 0.225, 0.15, 14]} />
            <meshStandardMaterial
              color="#f8fafc"
              emissive="#ffffff"
              emissiveIntensity={0.5}
              roughness={0.22}
              metalness={0.15}
            />
          </mesh>
        </group>
      ))}

      {/* d) Genangan Lumpur: Glossy dark-brown organic mud puddle patches */}
      {muds.map((m) => (
        <group key={m.id} position={m.position} quaternion={m.quaternion}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[m.radiusX * 2.2, m.radiusZ * 2.2]} />
            <meshStandardMaterial
              map={mudTex}
              transparent
              roughness={0.14}
              metalness={0.16}
              depthWrite={false}
              polygonOffset
              polygonOffsetFactor={-3}
              polygonOffsetUnits={-3}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
};

export default TrackObstacles;
