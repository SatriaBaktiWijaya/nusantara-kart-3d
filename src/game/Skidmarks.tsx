import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveRaceData, useGameStore } from '../store/gameStore';

const SEGMENTS_PER_TIRE = 160;
const TOTAL_QUADS = SEGMENTS_PER_TIRE * 2;
const TOTAL_VERTS = TOTAL_QUADS * 4;
const TOTAL_INDICES = TOTAL_QUADS * 6;
const MIN_STEP_SQ = 0.42 * 0.42;
const MAX_STEP_SQ = 14 * 14;
const MAX_AGE = 9.0;

interface TireStrokeState {
  active: boolean;
  prevCx: number;
  prevCy: number;
  prevCz: number;
  prevIx: number;
  prevIy: number;
  prevIz: number;
  prevOx: number;
  prevOy: number;
  prevOz: number;
  prevAlpha: number;
}

function createEmptyStroke(): TireStrokeState {
  return {
    active: false,
    prevCx: 0,
    prevCy: 0,
    prevCz: 0,
    prevIx: 0,
    prevIy: 0,
    prevIz: 0,
    prevOx: 0,
    prevOy: 0,
    prevOz: 0,
    prevAlpha: 0,
  };
}

/**
 * Real-time dynamic rear-tire skidmark ribbons rendered with a pre-allocated
 * ring-buffer BufferGeometry (160 quads per tire, zero GC allocations in useFrame).
 */
export const Skidmarks: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const weather = useGameStore((s) => s.weather);
  const selectedVehicle = useGameStore((s) => s.selectedVehicle);
  const selectedTrack = useGameStore((s) => s.selectedTrack);
  const raceId = useGameStore((s) => s.raceId);

  const { geometry, positions, colors, ages, startAlphas, endAlphas, activeMask } = useMemo(() => {
    const pos = new Float32Array(TOTAL_VERTS * 3);
    const col = new Float32Array(TOTAL_VERTS * 4);
    const idx = new Uint16Array(TOTAL_INDICES);

    for (let q = 0; q < TOTAL_QUADS; q++) {
      const v = q * 4;
      const i = q * 6;
      idx[i] = v;
      idx[i + 1] = v + 1;
      idx[i + 2] = v + 2;
      idx[i + 3] = v + 2;
      idx[i + 4] = v + 1;
      idx[i + 5] = v + 3;
    }

    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(pos, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(col, 4);
    colAttr.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('position', posAttr);
    geo.setAttribute('color', colAttr);
    geo.setIndex(new THREE.BufferAttribute(idx, 1));

    return {
      geometry: geo,
      positions: pos,
      colors: col,
      ages: new Float32Array(TOTAL_QUADS),
      startAlphas: new Float32Array(TOTAL_QUADS),
      endAlphas: new Float32Array(TOTAL_QUADS),
      activeMask: new Uint8Array(TOTAL_QUADS),
    };
  }, []);

  const ringRef = useRef({
    head: 0,
    leftStroke: createEmptyStroke(),
    rightStroke: createEmptyStroke(),
  });

  // Dispose BufferGeometry on unmount
  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  // Clear all skidmarks on new race, track change, or menu return
  useEffect(() => {
    activeMask.fill(0);
    ages.fill(0);
    startAlphas.fill(0);
    endAlphas.fill(0);
    positions.fill(0);
    colors.fill(0);
    ringRef.current.head = 0;
    ringRef.current.leftStroke.active = false;
    ringRef.current.rightStroke.active = false;

    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const colAttr = geometry.attributes.color as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }, [raceId, selectedTrack, geometry, activeMask, ages, startAlphas, endAlphas, positions, colors]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const ring = ringRef.current;

    let posDirty = false;
    let colDirty = false;

    // 1. Age and smoothly fade all active quads
    for (let q = 0; q < TOTAL_QUADS; q++) {
      if (activeMask[q] === 0) continue;

      const nextAge = ages[q] + dt;
      ages[q] = nextAge;

      const cBase = q * 16; // 4 verts * 4 RGBA floats
      if (nextAge >= MAX_AGE) {
        activeMask[q] = 0;
        colors[cBase + 3] = 0;
        colors[cBase + 7] = 0;
        colors[cBase + 11] = 0;
        colors[cBase + 15] = 0;
        colDirty = true;
      } else {
        // Quadratic ease-out fade over age
        const life = 1 - nextAge / MAX_AGE;
        const fade = life * life;
        const a0 = startAlphas[q] * fade;
        const a1 = endAlphas[q] * fade;
        colors[cBase + 3] = a0;
        colors[cBase + 7] = a0;
        colors[cBase + 11] = a1;
        colors[cBase + 15] = a1;
        colDirty = true;
      }
    }

    // 2. Determine if player rear tires should lay down new skidmarks
    const shouldMark =
      phase === 'racing' &&
      !liveRaceData.playerAirborne &&
      (liveRaceData.playerDriftLevel > 0 ||
        liveRaceData.playerSlipIntensity > 0.25 ||
        (liveRaceData.playerBraking && liveRaceData.playerSpeed > 15));

    if (!shouldMark) {
      ring.leftStroke.active = false;
      ring.rightStroke.active = false;
    } else {
      const px = liveRaceData.playerPos.x;
      const py = liveRaceData.playerPos.y + 0.05;
      const pz = liveRaceData.playerPos.z;
      const rotY = liveRaceData.playerRotY;
      const bankSin = Math.sin(liveRaceData.playerBankAngle);

      const fx = Math.sin(rotY);
      const fz = Math.cos(rotY);
      // Right vector perpendicular to heading in XZ plane
      const rx = -fz;
      const rz = fx;

      const isTwoWheeler = selectedVehicle === 'rxking' || selectedVehicle === 'vespa';
      const isTruck = selectedVehicle === 'truk_oleng';
      const rearBack = isTruck ? 1.15 : isTwoWheeler ? 0.72 : 0.88;
      const halfTrack = isTwoWheeler ? 0.06 : isTruck ? 0.72 : 0.56;
      const halfWidth = isTwoWheeler ? 0.11 : isTruck ? 0.19 : 0.15;

      const rearX = px - fx * rearBack;
      const rearZ = pz - fz * rearBack;

      const isWet = weather === 'hujan';
      const rCol = isWet ? 0.05 : 0.07;
      const gCol = isWet ? 0.08 : 0.07;
      const bCol = isWet ? 0.12 : 0.08;

      const driftBoost = liveRaceData.playerDriftLevel > 0 ? 0.35 + liveRaceData.playerDriftLevel * 0.14 : 0;
      const brakeBoost = liveRaceData.playerBraking && liveRaceData.playerSpeed > 15 ? 0.52 : 0;
      const intensity = Math.min(1, Math.max(liveRaceData.playerSlipIntensity, driftBoost, brakeBoost));
      const targetAlpha = isWet ? 0.18 + intensity * 0.28 : 0.28 + intensity * 0.44;

      // Left rear tire (-right)
      const lCx = rearX - rx * halfTrack;
      const lCz = rearZ - rz * halfTrack;
      const lCy = py + halfTrack * bankSin;

      // Right rear tire (+right)
      const rCx = rearX + rx * halfTrack;
      const rCz = rearZ + rz * halfTrack;
      const rCy = py - halfTrack * bankSin;

      const lStroke = ring.leftStroke;
      const rStroke = ring.rightStroke;

      // Check step distance using left tire (or average)
      let emitNow = false;
      if (!lStroke.active || !rStroke.active) {
        // Begin a fresh stroke without connecting from previous gap
        lStroke.active = true;
        lStroke.prevCx = lCx;
        lStroke.prevCy = lCy;
        lStroke.prevCz = lCz;
        lStroke.prevIx = lCx + rx * halfWidth;
        lStroke.prevIy = lCy - halfWidth * bankSin;
        lStroke.prevIz = lCz + rz * halfWidth;
        lStroke.prevOx = lCx - rx * halfWidth;
        lStroke.prevOy = lCy + halfWidth * bankSin;
        lStroke.prevOz = lCz - rz * halfWidth;
        lStroke.prevAlpha = 0; // soft fade-in on stroke start

        rStroke.active = true;
        rStroke.prevCx = rCx;
        rStroke.prevCy = rCy;
        rStroke.prevCz = rCz;
        rStroke.prevIx = rCx - rx * halfWidth;
        rStroke.prevIy = rCy + halfWidth * bankSin;
        rStroke.prevIz = rCz - rz * halfWidth;
        rStroke.prevOx = rCx + rx * halfWidth;
        rStroke.prevOy = rCy - halfWidth * bankSin;
        rStroke.prevOz = rCz + rz * halfWidth;
        rStroke.prevAlpha = 0;
      } else {
        const dx = lCx - lStroke.prevCx;
        const dz = lCz - lStroke.prevCz;
        const distSq = dx * dx + dz * dz;
        if (distSq > MAX_STEP_SQ) {
          // Teleport / track reset -> break stroke cleanly
          lStroke.active = false;
          rStroke.active = false;
        } else if (distSq >= MIN_STEP_SQ) {
          emitNow = true;
        }
      }

      if (emitNow) {
        const slot = ring.head;
        ring.head = (slot + 1) % SEGMENTS_PER_TIRE;

        // Write Left tire quad at index `slot`
        {
          const qIdx = slot;
          const pBase = qIdx * 12; // 4 verts * 3 floats
          const cBase = qIdx * 16; // 4 verts * 4 floats

          const currIx = lCx + rx * halfWidth;
          const currIy = lCy - halfWidth * bankSin;
          const currIz = lCz + rz * halfWidth;
          const currOx = lCx - rx * halfWidth;
          const currOy = lCy + halfWidth * bankSin;
          const currOz = lCz - rz * halfWidth;

          positions[pBase] = lStroke.prevOx;
          positions[pBase + 1] = lStroke.prevOy;
          positions[pBase + 2] = lStroke.prevOz;

          positions[pBase + 3] = lStroke.prevIx;
          positions[pBase + 4] = lStroke.prevIy;
          positions[pBase + 5] = lStroke.prevIz;

          positions[pBase + 6] = currOx;
          positions[pBase + 7] = currOy;
          positions[pBase + 8] = currOz;

          positions[pBase + 9] = currIx;
          positions[pBase + 10] = currIy;
          positions[pBase + 11] = currIz;

          const a0 = lStroke.prevAlpha;
          const a1 = targetAlpha;

          colors[cBase] = rCol;
          colors[cBase + 1] = gCol;
          colors[cBase + 2] = bCol;
          colors[cBase + 3] = a0;

          colors[cBase + 4] = rCol;
          colors[cBase + 5] = gCol;
          colors[cBase + 6] = bCol;
          colors[cBase + 7] = a0;

          colors[cBase + 8] = rCol;
          colors[cBase + 9] = gCol;
          colors[cBase + 10] = bCol;
          colors[cBase + 11] = a1;

          colors[cBase + 12] = rCol;
          colors[cBase + 13] = gCol;
          colors[cBase + 14] = bCol;
          colors[cBase + 15] = a1;

          ages[qIdx] = 0;
          startAlphas[qIdx] = a0;
          endAlphas[qIdx] = a1;
          activeMask[qIdx] = 1;

          lStroke.prevCx = lCx;
          lStroke.prevCy = lCy;
          lStroke.prevCz = lCz;
          lStroke.prevIx = currIx;
          lStroke.prevIy = currIy;
          lStroke.prevIz = currIz;
          lStroke.prevOx = currOx;
          lStroke.prevOy = currOy;
          lStroke.prevOz = currOz;
          lStroke.prevAlpha = a1;
        }

        // Write Right tire quad at index `SEGMENTS_PER_TIRE + slot`
        {
          const qIdx = SEGMENTS_PER_TIRE + slot;
          const pBase = qIdx * 12;
          const cBase = qIdx * 16;

          const currIx = rCx - rx * halfWidth;
          const currIy = rCy + halfWidth * bankSin;
          const currIz = rCz - rz * halfWidth;
          const currOx = rCx + rx * halfWidth;
          const currOy = rCy - halfWidth * bankSin;
          const currOz = rCz + rz * halfWidth;

          positions[pBase] = rStroke.prevIx;
          positions[pBase + 1] = rStroke.prevIy;
          positions[pBase + 2] = rStroke.prevIz;

          positions[pBase + 3] = rStroke.prevOx;
          positions[pBase + 4] = rStroke.prevOy;
          positions[pBase + 5] = rStroke.prevOz;

          positions[pBase + 6] = currIx;
          positions[pBase + 7] = currIy;
          positions[pBase + 8] = currIz;

          positions[pBase + 9] = currOx;
          positions[pBase + 10] = currOy;
          positions[pBase + 11] = currOz;

          const a0 = rStroke.prevAlpha;
          const a1 = targetAlpha;

          colors[cBase] = rCol;
          colors[cBase + 1] = gCol;
          colors[cBase + 2] = bCol;
          colors[cBase + 3] = a0;

          colors[cBase + 4] = rCol;
          colors[cBase + 5] = gCol;
          colors[cBase + 6] = bCol;
          colors[cBase + 7] = a0;

          colors[cBase + 8] = rCol;
          colors[cBase + 9] = gCol;
          colors[cBase + 10] = bCol;
          colors[cBase + 11] = a1;

          colors[cBase + 12] = rCol;
          colors[cBase + 13] = gCol;
          colors[cBase + 14] = bCol;
          colors[cBase + 15] = a1;

          ages[qIdx] = 0;
          startAlphas[qIdx] = a0;
          endAlphas[qIdx] = a1;
          activeMask[qIdx] = 1;

          rStroke.prevCx = rCx;
          rStroke.prevCy = rCy;
          rStroke.prevCz = rCz;
          rStroke.prevIx = currIx;
          rStroke.prevIy = currIy;
          rStroke.prevIz = currIz;
          rStroke.prevOx = currOx;
          rStroke.prevOy = currOy;
          rStroke.prevOz = currOz;
          rStroke.prevAlpha = a1;
        }

        posDirty = true;
        colDirty = true;
      }
    }

    if (posDirty) {
      (geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
    if (colDirty) {
      (geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }
  });

  return (
    <mesh geometry={geometry} frustumCulled={false} renderOrder={2}>
      <meshBasicMaterial
        vertexColors
        transparent
        depthWrite={false}
        side={THREE.DoubleSide}
        polygonOffset
        polygonOffsetFactor={-2}
        polygonOffsetUnits={-2}
      />
    </mesh>
  );
};
