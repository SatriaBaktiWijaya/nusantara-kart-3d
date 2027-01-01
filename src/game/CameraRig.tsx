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

  const smoothYawRef = useRef(0);
  const smoothYRef = useRef(0);
  const smoothLateralRef = useRef(0);
  const smoothDistRef = useRef(5.5);
  const smoothBankRef = useRef(0);
  const smoothAirRef = useRef(0);
  const initializedRef = useRef(false);

  // Reusable scratch vectors to avoid GC churn at 60fps
  const desiredLook = useRef(new THREE.Vector3());
  const frameCounterRef = useRef(0);

  useEffect(() => {
    initializedRef.current = false;
    smoothBankRef.current = 0;
    smoothAirRef.current = 0;
    smoothLateralRef.current = 0;
    smoothDistRef.current = 5.5;
  }, [raceId, cameraMode]);

  const updateCameraNow = useRef((rawCamera: unknown, t: number, dt: number) => {
    const camera = rawCamera as THREE.PerspectiveCamera;
    const storeState = useGameStore.getState();
    const activeCameraMode = storeState.cameraMode;
    const activeVehicle = storeState.selectedVehicle;
    const activePhase = storeState.phase;
    const spec = VEHICLES[activeVehicle];

    const pos = liveRaceData.playerPos;
    const rotY = liveRaceData.playerRotY;
    const speed = liveRaceData.playerSpeed;
    const steer = liveRaceData.playerSteer;
    const boost = liveRaceData.playerBoost;
    const roll = liveRaceData.playerRoll;
    const pitch = liveRaceData.playerPitch;
    const hopY = liveRaceData.playerHopY;
    const bankAngle = liveRaceData.playerBankAngle;
    const airborne = liveRaceData.playerAirborne;
    const lookBack = liveRaceData.lookBack;

    // Smoothly damp Mario Kart 8-style track banking & airborne feel
    smoothBankRef.current = THREE.MathUtils.lerp(
      smoothBankRef.current,
      bankAngle,
      1 - Math.exp(-7.5 * dt)
    );
    smoothAirRef.current = THREE.MathUtils.lerp(
      smoothAirRef.current,
      airborne ? 1 : 0,
      1 - Math.exp(-6.5 * dt)
    );
    const bank = smoothBankRef.current;
    const airFactor = smoothAirRef.current;

    const fx = Math.sin(rotY);
    const fz = Math.cos(rotY);
    // Right vector in world XZ (driver's right = forward x up)
    const rx = -fz;
    const rz = fx;

    const speedRatio = THREE.MathUtils.clamp(Math.abs(speed) / spec.physics.maxSpeed, 0, 1.35);
    const isBoosting = boost > 0;

    // Smoothly decay collision impact shake & compute crisp high-frequency camera punch
    const colShake = liveRaceData.collisionShake;
    if (colShake > 0.001) {
      liveRaceData.collisionShake = Math.max(0, colShake - dt * 4.2);
    } else {
      liveRaceData.collisionShake = 0;
    }
    const impactMag = colShake * colShake;
    const impactX = impactMag > 0 ? Math.sin(t * 97) * impactMag * 0.34 : 0;
    const impactY = impactMag > 0 ? Math.cos(t * 83) * impactMag * 0.24 : 0;
    const impactZ = impactMag > 0 ? Math.sin(t * 71) * impactMag * 0.18 : 0;
    const impactRoll = impactMag > 0 ? Math.sin(t * 67) * impactMag * 0.065 : 0;

    if (activeCameraMode === 'tpp') {
      // Zero longitudinal lag: anchor camera directly to playerPos at a tightly controlled hero distance,
      // smoothing ONLY camera yaw, height, distance & subtle lateral offset so the vehicle NEVER shoots far ahead!
      const targetDist = (isBoosting ? 6.05 : 5.5) + airFactor * 0.45;
      const height = 2.85 + airFactor * 0.2;
      const lookAhead = 7.5;
      const targetLateral = lookBack ? 0 : -steer * 0.65;

      if (!initializedRef.current || activePhase === 'countdown' || activePhase === 'loading') {
        smoothYawRef.current = rotY;
        smoothYRef.current = pos.y;
        smoothLateralRef.current = targetLateral;
        smoothDistRef.current = targetDist;
        initializedRef.current = true;
      } else {
        // Shortest-angle yaw damping (keeps cornering fluid without falling behind forward velocity!)
        let yawDiff = rotY - smoothYawRef.current;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        smoothYawRef.current += yawDiff * (1 - Math.exp(-9.5 * dt));

        // Vertical tracking never lags below rising slopes
        const targetY = pos.y;
        smoothYRef.current = Math.max(
          targetY - 0.15,
          THREE.MathUtils.lerp(smoothYRef.current, targetY, 1 - Math.exp(-16 * dt))
        );
        smoothLateralRef.current = THREE.MathUtils.lerp(
          smoothLateralRef.current,
          targetLateral,
          1 - Math.exp(-7 * dt)
        );
        smoothDistRef.current = THREE.MathUtils.lerp(
          smoothDistRef.current,
          targetDist,
          1 - Math.exp(-6 * dt)
        );
      }

      const cYaw = smoothYawRef.current;
      const cfx = Math.sin(cYaw);
      const cfz = Math.cos(cYaw);
      const crx = -cfz;
      const crz = cfx;
      const dist = smoothDistRef.current;
      const lat = smoothLateralRef.current;

      // Subtle high-speed / boost shake + crisp collision impact punch
      const shakeMag = isBoosting ? 0.035 : speedRatio > 0.9 ? 0.01 : 0;
      const shakeX = (shakeMag ? Math.sin(t * 53) * shakeMag : 0) + impactX;
      const shakeY = (shakeMag ? Math.cos(t * 47) * shakeMag : 0) + impactY;

      if (lookBack) {
        camera.position.set(
          pos.x + cfx * 5.2 + shakeX,
          smoothYRef.current + 2.45 + shakeY,
          pos.z + cfz * 5.2 + impactZ
        );
        desiredLook.current.set(
          pos.x - cfx * 6.0,
          smoothYRef.current + 1.15,
          pos.z - cfz * 6.0
        );
      } else {
        camera.position.set(
          pos.x - cfx * dist + crx * lat + shakeX,
          smoothYRef.current + height + hopY * 0.35 + shakeY,
          pos.z - cfz * dist + crz * lat + impactZ
        );
        desiredLook.current.set(
          pos.x + cfx * lookAhead + crx * (steer * 0.85),
          smoothYRef.current + 1.25 + pitch * 1.4 + airFactor * 0.5,
          pos.z + cfz * lookAhead + crz * (steer * 0.85)
        );
      }

      camera.lookAt(desiredLook.current);
      // Subtle 0.25x road-bank roll in TPP + impact jolt roll
      camera.rotateZ((lookBack ? -1 : 1) * bank * 0.25 + impactRoll);

      const targetFov =
        (isBoosting ? 69 : 60 + speedRatio * 4.5) + airFactor * 4.0 + impactMag * 2.0;
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 7));
      camera.updateProjectionMatrix();
    } else if (activeCameraMode === 'fpp') {
      const { cockpitHeight, cockpitForward } = spec.physics;
      // Subtle engine vibration in cockpit (quiet at idle, scales up with speed/boost)
      const vibAmp = 0.002 + speedRatio * 0.004 + (isBoosting ? 0.006 : 0);
      const vibY = Math.sin(t * 42) * vibAmp;

      // Dead-center laterally (0) and pulled slightly back so both grips, hands, mirrors & gauges frame symmetrically
      const camForward = cockpitForward - 0.24;
      const eyeX = pos.x + fx * camForward + rx * (impactX * 0.28);
      const eyeY = pos.y + hopY + cockpitHeight + vibY + impactY * 0.28;
      const eyeZ = pos.z + fz * camForward + rz * (impactX * 0.28);

      camera.position.set(eyeX, eyeY, eyeZ);

      // Scale banking & chassis roll by speed factor so standing still or driving slowly NEVER tilts the camera
      const speedRollFactor = THREE.MathUtils.clamp(Math.abs(speed) / 22, 0, 1);
      const chassisRoll = roll - bankAngle;
      const vehicleRoll = bank * speedRollFactor * 0.25 + chassisRoll * speedRollFactor * 0.35;

      // Clean Euler 'YXZ' orientation (avoids lookAt + post-hoc rotateZ yaw/roll skew)
      const camYaw = lookBack ? rotY : rotY + Math.PI;
      const camPitch =
        (lookBack ? pitch : -pitch) * 0.85 - 0.025 + (lookBack ? 0 : airFactor * 0.055);
      const camRoll = (lookBack ? vehicleRoll : -vehicleRoll) + impactRoll * 0.85;

      camera.rotation.set(camPitch, camYaw, camRoll, 'YXZ');

      const targetFov =
        (isBoosting ? 84 : 72 + speedRatio * 4.5) + airFactor * 5.0 + impactMag * 2.0;
      camera.fov = !initializedRef.current
        ? targetFov
        : THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 8));
      camera.updateProjectionMatrix();
      initializedRef.current = true;
    } else {
      // 'hood' — low fast hood / bumper camera
      const hoodForward = 1.18;
      const hoodHeight = Math.max(1.02, spec.physics.cockpitHeight * 0.72);
      const vibY = Math.sin(t * 48) * (isBoosting ? 0.012 : 0.004);

      const eyeX = pos.x + fx * hoodForward + rx * (impactX * 0.45);
      const eyeY = pos.y + hopY + hoodHeight + vibY + impactY * 0.4;
      const eyeZ = pos.z + fz * hoodForward + rz * (impactX * 0.45);

      camera.position.set(eyeX, eyeY, eyeZ);

      const dirSign = lookBack ? -1 : 1;
      const lookDist = 20;
      const airPitchLift = lookBack ? 0 : airFactor * 1.05;
      desiredLook.current.set(
        eyeX + fx * lookDist * dirSign,
        eyeY - pitch * lookDist * dirSign * 0.8 - 0.4 + airPitchLift,
        eyeZ + fz * lookDist * dirSign
      );

      camera.lookAt(desiredLook.current);
      const chassisRoll = roll - bankAngle;
      const hoodRoll = chassisRoll * 0.45 + bank * 0.5;
      camera.rotateZ((lookBack ? -hoodRoll : hoodRoll) + impactRoll);

      const targetFov =
        (isBoosting ? 82 : 70 + speedRatio * 6) + airFactor * 6.5 + impactMag * 2.2;
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 8));
      camera.updateProjectionMatrix();
      initializedRef.current = true;
    }
  });

  // Register synchronous lockstep camera updater so PlayerKart moves camera on the EXACT SAME FRAME
  useEffect(() => {
    const syncFn = (rawCamera: unknown, elapsedTime: number, dt: number) => {
      liveRaceData.cameraSyncedFrame = frameCounterRef.current;
      updateCameraNow.current(rawCamera, elapsedTime, dt);
    };
    liveRaceData.syncCamera = syncFn;
    return () => {
      if (liveRaceData.syncCamera === syncFn) {
        liveRaceData.syncCamera = null;
      }
    };
  }, []);

  // Fallback tick only if PlayerKart didn't already run syncCamera this frame (e.g. paused)
  useFrame((state, rawDelta) => {
    const curFrame = frameCounterRef.current;
    frameCounterRef.current += 1;
    if (liveRaceData.cameraSyncedFrame !== curFrame) {
      updateCameraNow.current(state.camera, state.clock.elapsedTime, Math.min(rawDelta, 0.05));
    }
  });

  return null;
};
