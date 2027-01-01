import React, { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { VEHICLES } from '../types/game';
import { liveRaceData, useGameStore } from '../store/gameStore';

export const CameraRig: React.FC = () => {
  const cameraMode = useGameStore((s) => s.cameraMode);
  const selectedVehicle = useGameStore((s) => s.selectedVehicle);
  const phase = useGameStore((s) => s.phase);
  const raceId = useGameStore((s) => s.raceId);

  const smoothPosRef = useRef(new THREE.Vector3(0, 4, -8));
  const smoothLookRef = useRef(new THREE.Vector3(0, 1, 0));
  const initializedRef = useRef(false);

  // Reusable scratch vectors to avoid GC churn at 60fps
  const desiredPos = useRef(new THREE.Vector3());
  const desiredLook = useRef(new THREE.Vector3());

  useEffect(() => {
    initializedRef.current = false;
  }, [raceId, cameraMode]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const camera = state.camera as THREE.PerspectiveCamera;
    const spec = VEHICLES[selectedVehicle];

    const pos = liveRaceData.playerPos;
    const rotY = liveRaceData.playerRotY;
    const speed = liveRaceData.playerSpeed;
    const steer = liveRaceData.playerSteer;
    const boost = liveRaceData.playerBoost;
    const roll = liveRaceData.playerRoll;
    const pitch = liveRaceData.playerPitch;
    const hopY = liveRaceData.playerHopY;
    const lookBack = liveRaceData.lookBack;

    const fx = Math.sin(rotY);
    const fz = Math.cos(rotY);
    // Right vector in world XZ (driver's right = forward x up)
    const rx = -fz;
    const rz = fx;

    const speedRatio = THREE.MathUtils.clamp(Math.abs(speed) / spec.physics.maxSpeed, 0, 1.35);
    const isBoosting = boost > 0;
    const t = state.clock.elapsedTime;

    if (cameraMode === 'tpp') {
      const baseDist = isBoosting ? 7.35 : 6.45;
      const height = 3.05;
      const lookAhead = 7.5;
      const lateralOffset = lookBack ? 0 : -steer * 0.9;

      if (lookBack) {
        desiredPos.current.set(
          pos.x + fx * 5.6,
          pos.y + 2.55,
          pos.z + fz * 5.6
        );
        desiredLook.current.set(
          pos.x - fx * 6.0,
          pos.y + 1.15,
          pos.z - fz * 6.0
        );
      } else {
        desiredPos.current.set(
          pos.x - fx * baseDist + rx * lateralOffset,
          pos.y + height + hopY * 0.35,
          pos.z - fz * baseDist + rz * lateralOffset
        );
        desiredLook.current.set(
          pos.x + fx * lookAhead + rx * (steer * 1.15),
          pos.y + 1.2 + pitch * 3.0,
          pos.z + fz * lookAhead + rz * (steer * 1.15)
        );
      }

      if (!initializedRef.current || phase === 'countdown') {
        smoothPosRef.current.copy(desiredPos.current);
        smoothLookRef.current.copy(desiredLook.current);
        initializedRef.current = true;
      } else {
        const posLerp = 1 - Math.exp(-10.5 * dt);
        const lookLerp = 1 - Math.exp(-13.0 * dt);
        smoothPosRef.current.lerp(desiredPos.current, posLerp);
        smoothLookRef.current.lerp(desiredLook.current, lookLerp);
      }

      // Subtle high-speed / boost shake
      const shakeMag = isBoosting ? 0.055 : speedRatio > 0.85 ? 0.018 : 0;
      const shakeX = shakeMag ? Math.sin(t * 53) * shakeMag : 0;
      const shakeY = shakeMag ? Math.cos(t * 47) * shakeMag : 0;

      camera.position.set(
        smoothPosRef.current.x + shakeX,
        smoothPosRef.current.y + shakeY,
        smoothPosRef.current.z
      );
      camera.lookAt(smoothLookRef.current);

      const targetFov = isBoosting ? 78 : 62 + speedRatio * 6.5;
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 7));
      camera.updateProjectionMatrix();
    } else if (cameraMode === 'fpp') {
      const { cockpitHeight, cockpitForward } = spec.physics;
      // Subtle engine vibration in cockpit
      const vibAmp = 0.004 + speedRatio * 0.005 + (isBoosting ? 0.008 : 0);
      const vibY = Math.sin(t * 42) * vibAmp;

      const eyeX = pos.x + fx * cockpitForward;
      const eyeY = pos.y + hopY + cockpitHeight + vibY;
      const eyeZ = pos.z + fz * cockpitForward;

      camera.position.set(eyeX, eyeY, eyeZ);

      const dirSign = lookBack ? -1 : 1;
      const lookDist = 18;
      const turnPeek = lookBack ? 0 : -steer * 1.4;

      desiredLook.current.set(
        eyeX + fx * lookDist * dirSign + rx * turnPeek,
        eyeY - pitch * lookDist * dirSign * 0.85 - 0.35,
        eyeZ + fz * lookDist * dirSign + rz * turnPeek
      );

      camera.lookAt(desiredLook.current);
      // Apply banking roll when turning/drifting
      camera.rotateZ(lookBack ? -roll * 1.15 : roll * 1.15);

      const targetFov = isBoosting ? 80 : 68 + speedRatio * 5;
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 8));
      camera.updateProjectionMatrix();
      initializedRef.current = true;
    } else {
      // 'hood' — low fast hood / bumper camera
      const hoodForward = 1.18;
      const hoodHeight = Math.max(1.02, spec.physics.cockpitHeight * 0.72);
      const vibY = Math.sin(t * 48) * (isBoosting ? 0.012 : 0.004);

      const eyeX = pos.x + fx * hoodForward;
      const eyeY = pos.y + hopY + hoodHeight + vibY;
      const eyeZ = pos.z + fz * hoodForward;

      camera.position.set(eyeX, eyeY, eyeZ);

      const dirSign = lookBack ? -1 : 1;
      const lookDist = 20;
      desiredLook.current.set(
        eyeX + fx * lookDist * dirSign,
        eyeY - pitch * lookDist * dirSign * 0.8 - 0.4,
        eyeZ + fz * lookDist * dirSign
      );

      camera.lookAt(desiredLook.current);
      camera.rotateZ(lookBack ? -roll * 0.7 : roll * 0.7);

      const targetFov = isBoosting ? 82 : 70 + speedRatio * 6;
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 8));
      camera.updateProjectionMatrix();
      initializedRef.current = true;
    }
  });

  return null;
};
