import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TRACKS, TrackId, VEHICLES, VehicleId } from '../types/game';
import { liveRaceData, useGameStore } from '../store/gameStore';
import {
  findClosestOnTrack,
  getStartGridTransform,
  getTrackData,
} from '../tracks/trackMath';
import { FPPCockpit, VehicleModel } from './VehicleModel';
import { audioEngine } from './AudioEngine';

const VEHICLE_COLLISION_RADIUS: Record<VehicleId, number> = {
  rxking: 1.1,
  vespa: 1.1,
  bajaj: 1.35,
  kijang: 1.65,
  angkot: 1.65,
  truk_oleng: 1.95,
};

// Gear top-speed fractions of spec.physics.maxSpeed (5-speed standard, 6-speed for RX-King)
const GEAR_TOP_RATIOS_5 = [0.24, 0.43, 0.65, 0.88, 1.22];
const GEAR_TOP_RATIOS_6 = [0.21, 0.36, 0.53, 0.72, 0.92, 1.24];

type ExtendedAudioEngine = typeof audioEngine & {
  updateEngine: (
    speedRatio: number,
    isDrifting: boolean,
    boostActive: boolean,
    vehicleId: VehicleId,
    rpmRatio?: number,
    throttleLoad?: number,
    gear?: number
  ) => void;
  playGearShift?: (upshift: boolean) => void;
  playCollision?: (intensity: number) => void;
};
const extAudio = audioEngine as ExtendedAudioEngine;

interface KeyState {
  gas: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  hop: boolean;
}

interface VisualState {
  steerAngle: number;
  wheelSpin: number;
  isDrifting: boolean;
  driftLevel: 0 | 1 | 2 | 3;
  boostActive: boolean;
  invincible: boolean;
  stunSpin: number;
  speedKmh: number;
  rpmRatio: number;
  slipIntensity: number;
}

export const PlayerKart: React.FC<{ trackId: TrackId }> = ({ trackId }) => {
  const selectedVehicle = useGameStore((s) => s.selectedVehicle);
  const phase = useGameStore((s) => s.phase);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const raceId = useGameStore((s) => s.raceId);

  const track = useMemo(() => getTrackData(trackId), [trackId]);
  const trackSpec = TRACKS[trackId];
  const spec = VEHICLES[selectedVehicle];

  const groupRef = useRef<THREE.Group>(null);
  const keysRef = useRef<KeyState>({
    gas: false,
    brake: false,
    left: false,
    right: false,
    hop: false,
  });
  const prevHopPressedRef = useRef(false);

  // Mutable 60fps physics state
  const physRef = useRef({
    x: 0,
    y: 0,
    z: 0,
    rotY: 0,
    speed: 0,
    prevSpeed: 0,
    gear: 1,
    rpmRatio: 0.14,
    shiftCutTimer: 0,
    shiftCooldown: 0,
    knockbackVx: 0,
    knockbackVz: 0,
    collisionSfxCooldown: 0,
    steer: 0,
    visualSteer: 0,
    visualYaw: 0,
    slipAngle: 0,
    slipIntensity: 0,
    weightPitch: 0,
    weightRoll: 0,
    roll: 0,
    pitch: 0,
    bankAngle: 0,
    hopY: 0,
    airVelY: 0,
    isAirborne: false,
    isJumpAirtime: false,
    landingStabilizeTimer: 0,
    squashY: 0,
    squashVel: 0,
    wheelSpin: 0,
    isDrifting: false,
    driftDir: 0 as -1 | 0 | 1,
    driftCharge: 0,
    driftLevel: 0 as 0 | 1 | 2 | 3,
    boostTimer: 0,
    boostPadCooldown: 0,
    stunTimer: 0,
    stunSpin: 0,
    invincibleTimer: 0,
    hintIndex: 0,
    prevT: 0,
    passedHalfway: false,
    lap: 1,
    finished: false,
    raceTimeMs: 0,
    currentLapStartMs: 0,
    bestLapMs: null as number | null,
    hudTimer: 0,
    visualTimer: 0,
  });

  const [visual, setVisual] = useState<VisualState>({
    steerAngle: 0,
    wheelSpin: 0,
    isDrifting: false,
    driftLevel: 0,
    boostActive: false,
    invincible: false,
    stunSpin: 0,
    speedKmh: 0,
    rpmRatio: 0,
    slipIntensity: 0,
  });

  // Reset player onto starting grid slot 5 whenever race starts / track / vehicle changes
  useEffect(() => {
    const start = getStartGridTransform(track, 5);
    const p = physRef.current;
    p.x = start.position.x;
    p.y = start.position.y;
    p.z = start.position.z;
    p.rotY = start.rotationY;
    p.speed = 0;
    p.prevSpeed = 0;
    p.gear = 1;
    p.rpmRatio = 0.14;
    p.shiftCutTimer = 0;
    p.shiftCooldown = 0;
    p.knockbackVx = 0;
    p.knockbackVz = 0;
    p.collisionSfxCooldown = 0;
    p.steer = 0;
    p.visualSteer = 0;
    p.visualYaw = 0;
    p.slipAngle = 0;
    p.slipIntensity = 0;
    p.weightPitch = 0;
    p.weightRoll = 0;
    p.roll = 0;
    p.pitch = 0;
    p.bankAngle = 0;
    p.hopY = 0;
    p.airVelY = 0;
    p.isAirborne = false;
    p.isJumpAirtime = false;
    p.landingStabilizeTimer = 0;
    p.squashY = 0;
    p.squashVel = 0;
    p.wheelSpin = 0;
    p.isDrifting = false;
    p.driftDir = 0;
    p.driftCharge = 0;
    p.driftLevel = 0;
    p.boostTimer = 0;
    p.boostPadCooldown = 0;
    p.stunTimer = 0;
    p.stunSpin = 0;
    p.invincibleTimer = 0;
    p.prevT = start.t;
    p.passedHalfway = false;
    p.lap = 1;
    p.finished = false;
    p.raceTimeMs = 0;
    p.currentLapStartMs = 0;
    p.bestLapMs = null;
    p.hudTimer = 0;
    p.visualTimer = 0;

    const closest = findClosestOnTrack(track, p.x, p.z);
    p.hintIndex = closest.sampleIndex;
    p.y = closest.surfaceY;
    p.bankAngle = closest.bankAngle;

    liveRaceData.playerPos.x = p.x;
    liveRaceData.playerPos.y = p.y;
    liveRaceData.playerPos.z = p.z;
    liveRaceData.playerRotY = p.rotY;
    liveRaceData.playerSpeed = 0;
    liveRaceData.playerSteer = 0;
    liveRaceData.playerDriftLevel = 0;
    liveRaceData.playerBoost = 0;
    liveRaceData.playerRoll = 0;
    liveRaceData.playerPitch = 0;
    liveRaceData.playerHopY = 0;
    liveRaceData.playerBankAngle = closest.bankAngle;
    liveRaceData.playerSlipIntensity = 0;
    liveRaceData.playerAirborne = false;
    liveRaceData.playerBraking = false;
    liveRaceData.pendingJump = 0;
    liveRaceData.pendingBump = 0;
    liveRaceData.inMud = false;
    liveRaceData.lookBack = false;

    const existing = liveRaceData.racers['player'];
    liveRaceData.racers['player'] = {
      id: 'player',
      name: existing?.name ?? 'Kamu',
      vehicleId: selectedVehicle,
      isPlayer: true,
      x: p.x,
      y: p.y,
      z: p.z,
      rotationY: p.rotY,
      speed: 0,
      lap: 1,
      trackProgress: start.t,
      totalProgress: start.t > 0.75 ? start.t - 1 : start.t,
      position: 6,
      finished: false,
      finishTime: null,
      stunTimer: 0,
      invincibleTimer: 0,
    };

    if (groupRef.current) {
      groupRef.current.position.set(p.x, p.y, p.z);
      groupRef.current.rotation.set(0, p.rotY, 0);
      groupRef.current.scale.set(1, 1, 1);
    }
  }, [track, raceId, selectedVehicle]);

  // Keyboard input listeners
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (
        code === 'Space' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      const k = keysRef.current;
      if (code === 'KeyW' || code === 'ArrowUp') k.gas = true;
      if (code === 'KeyS' || code === 'ArrowDown') k.brake = true;
      if (code === 'KeyA' || code === 'ArrowLeft') k.left = true;
      if (code === 'KeyD' || code === 'ArrowRight') k.right = true;
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') k.hop = true;
      if ((code === 'KeyE' || code === 'KeyF' || code === 'Enter') && !e.repeat) {
        liveRaceData.useItemRequested = true;
      }
      if (code === 'KeyR' && !e.repeat) {
        liveRaceData.resetRequested = true;
      }
      if (code === 'KeyB' || code === 'KeyV') {
        liveRaceData.lookBack = true;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      const k = keysRef.current;
      if (code === 'KeyW' || code === 'ArrowUp') k.gas = false;
      if (code === 'KeyS' || code === 'ArrowDown') k.brake = false;
      if (code === 'KeyA' || code === 'ArrowLeft') k.left = false;
      if (code === 'KeyD' || code === 'ArrowRight') k.right = false;
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') k.hop = false;
      if (code === 'KeyB' || code === 'KeyV') {
        liveRaceData.lookBack = false;
      }
    };

    const onBlur = () => {
      keysRef.current = { gas: false, brake: false, left: false, right: false, hop: false };
      liveRaceData.lookBack = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const p = physRef.current;
    const keys = keysRef.current;

    if (phase === 'paused' || phase === 'menu') {
      extAudio.updateEngine(0, false, false, selectedVehicle, 0.14, 0, 1);
      return;
    }

    if (phase === 'loading' || phase === 'countdown') {
      // Allow revving engine on the starting grid during countdown
      const targetRev = phase === 'countdown' && keys.gas ? 0.72 : 0.14;
      p.rpmRatio = THREE.MathUtils.lerp(p.rpmRatio, targetRev, Math.min(1, dt * 10));
      p.gear = 1;
      extAudio.updateEngine(
        phase === 'countdown' && keys.gas ? 0.35 : 0.04,
        false,
        false,
        selectedVehicle,
        p.rpmRatio,
        phase === 'countdown' && keys.gas ? 0.85 : 0.1,
        1
      );
      if (groupRef.current) {
        groupRef.current.position.set(p.x, p.y, p.z);
        groupRef.current.rotation.set(0, p.rotY, 0);
      }
      liveRaceData.syncCamera?.(state.camera, state.clock.elapsedTime, dt);
      p.hudTimer += dt;
      if (p.hudTimer >= 0.05) {
        p.hudTimer = 0;
        useGameStore.getState().updateHud({ rpmRatio: p.rpmRatio, gear: 1 });
      }
      return;
    }

    if (phase === 'finished') {
      // Gentle coast-down after finish line
      p.speed = THREE.MathUtils.lerp(p.speed, 0, Math.min(1, dt * 1.8));
      p.x += Math.sin(p.rotY) * p.speed * dt;
      p.z += Math.cos(p.rotY) * p.speed * dt;
      const closest = findClosestOnTrack(track, p.x, p.z, p.hintIndex);
      p.hintIndex = closest.sampleIndex;
      p.y = THREE.MathUtils.lerp(p.y, closest.surfaceY, Math.min(1, dt * 12));
      p.bankAngle = THREE.MathUtils.lerp(p.bankAngle, closest.bankAngle, Math.min(1, dt * 10));
      p.wheelSpin += p.speed * dt * 2.5;
      p.rpmRatio = THREE.MathUtils.lerp(p.rpmRatio, 0.14, Math.min(1, dt * 4));
      if (groupRef.current) {
        groupRef.current.position.set(p.x, p.y, p.z);
        groupRef.current.rotation.set(0, p.rotY, p.bankAngle, 'YXZ');
        groupRef.current.scale.set(1, 1, 1);
      }
      liveRaceData.playerPos.x = p.x;
      liveRaceData.playerPos.y = p.y;
      liveRaceData.playerPos.z = p.z;
      liveRaceData.playerSpeed = p.speed;
      liveRaceData.playerBankAngle = p.bankAngle;
      liveRaceData.playerSlipIntensity = 0;
      liveRaceData.playerBraking = false;
      liveRaceData.playerAirborne = false;
      liveRaceData.syncCamera?.(state.camera, state.clock.elapsedTime, dt);
      extAudio.updateEngine(0.05, false, false, selectedVehicle, p.rpmRatio, 0.08, p.gear);
      return;
    }

    // ================= ACTIVE RACING PHYSICS =================
    p.raceTimeMs += dt * 1000;

    // Consume pending item/hazard effects from ItemsSystem
    if (liveRaceData.pendingBoost > 0) {
      p.boostTimer = Math.max(p.boostTimer, liveRaceData.pendingBoost);
      liveRaceData.pendingBoost = 0;
    }
    if (liveRaceData.pendingInvincible > 0) {
      p.invincibleTimer = Math.max(p.invincibleTimer, liveRaceData.pendingInvincible);
      liveRaceData.pendingInvincible = 0;
    }
    if (liveRaceData.pendingStun > 0) {
      if (p.invincibleTimer <= 0) {
        p.stunTimer = Math.max(p.stunTimer, liveRaceData.pendingStun);
        p.isDrifting = false;
        p.driftDir = 0;
        p.driftCharge = 0;
        p.driftLevel = 0;
      }
      liveRaceData.pendingStun = 0;
    }

    // Consume Jump Ramp & Polisi Tidur triggers
    if (liveRaceData.pendingJump > 0) {
      p.airVelY = Math.max(p.airVelY, liveRaceData.pendingJump);
      p.isAirborne = true;
      p.isJumpAirtime = true;
      liveRaceData.playerAirborne = true;
      liveRaceData.pendingJump = 0;
      if (p.isDrifting) {
        p.isDrifting = false;
        p.driftDir = 0;
        p.driftCharge = 0;
        p.driftLevel = 0;
      }
    }
    if (liveRaceData.pendingBump > 0) {
      p.airVelY = Math.max(p.airVelY, liveRaceData.pendingBump);
      liveRaceData.pendingBump = 0;
    }

    // Handle R reset to track center
    if (liveRaceData.resetRequested) {
      liveRaceData.resetRequested = false;
      const c = findClosestOnTrack(track, p.x, p.z, p.hintIndex);
      p.x = c.point.x;
      p.y = c.surfaceY + 0.3;
      p.z = c.point.z;
      p.rotY = Math.atan2(c.tangent.x, c.tangent.z);
      p.speed = 0;
      p.gear = 1;
      p.rpmRatio = 0.14;
      p.shiftCutTimer = 0;
      p.shiftCooldown = 0;
      p.knockbackVx = 0;
      p.knockbackVz = 0;
      p.hopY = 0;
      p.airVelY = 0;
      p.isAirborne = false;
      p.isJumpAirtime = false;
      p.landingStabilizeTimer = 0;
      p.squashY = 0;
      p.squashVel = 0;
      p.isDrifting = false;
      p.driftDir = 0;
      p.driftCharge = 0;
      p.driftLevel = 0;
      p.stunTimer = 0;
      p.stunSpin = 0;
      liveRaceData.playerAirborne = false;
      useGameStore.getState().showNotification('Reset ke lintasan!', '#38bdf8');
    }

    // Timers
    if (p.boostTimer > 0) p.boostTimer = Math.max(0, p.boostTimer - dt);
    if (p.boostPadCooldown > 0) p.boostPadCooldown = Math.max(0, p.boostPadCooldown - dt);
    if (p.invincibleTimer > 0) p.invincibleTimer = Math.max(0, p.invincibleTimer - dt);
    if (p.shiftCutTimer > 0) p.shiftCutTimer = Math.max(0, p.shiftCutTimer - dt);
    if (p.shiftCooldown > 0) p.shiftCooldown = Math.max(0, p.shiftCooldown - dt);
    if (p.collisionSfxCooldown > 0) p.collisionSfxCooldown = Math.max(0, p.collisionSfxCooldown - dt);
    if (p.landingStabilizeTimer > 0) p.landingStabilizeTimer = Math.max(0, p.landingStabilizeTimer - dt);

    const isStunned = p.stunTimer > 0;
    if (isStunned) {
      p.stunTimer = Math.max(0, p.stunTimer - dt);
      p.stunSpin += dt * 11.5;
    } else if (Math.abs(p.stunSpin) > 0.01) {
      p.stunSpin = THREE.MathUtils.lerp(p.stunSpin, 0, Math.min(1, dt * 12));
    } else {
      p.stunSpin = 0;
    }

    // Progressive steering inertia (+1 = left, -1 = right): ~10/s turn-in, ~14/s crisp return-to-center
    const rawSteer = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
    const steerLerpRate = rawSteer === 0 || isStunned ? 14 : 10;
    p.steer = THREE.MathUtils.lerp(
      p.steer,
      isStunned ? 0 : rawSteer,
      Math.min(1, dt * steerLerpRate)
    );

    // Hop & Drift logic
    const hopJustPressed = keys.hop && !prevHopPressedRef.current;
    prevHopPressedRef.current = keys.hop;

    if (hopJustPressed && p.hopY <= 0.02 && !p.isAirborne && !isStunned) {
      p.airVelY = 5.4;
    }

    // Vertical hop / jump ramp / bump integration with gravity (-26) & landing boost
    if (p.hopY > 0 || p.airVelY > 0) {
      p.hopY += p.airVelY * dt;
      p.airVelY -= 26 * dt;
      if (p.hopY <= 0) {
        p.hopY = 0;
        const impactVel = -p.airVelY;
        p.airVelY = 0;
        // Planted touchdown: damp lateral slip immediately so landing never snap-spins
        p.slipAngle *= 0.25;
        p.landingStabilizeTimer = p.isJumpAirtime ? 0.32 : 0.18;
        if (p.isJumpAirtime) {
          p.boostTimer = Math.max(p.boostTimer, 0.75);
          p.squashY = -0.22;
          p.squashVel = 0;
          audioEngine.playBoost();
          useGameStore.getState().showNotification('AIRTIME BOOST!', '#38bdf8');
        } else if (impactVel > 3.5) {
          p.squashY = -Math.min(0.14, impactVel * 0.018);
          p.squashVel = 0;
        }
        p.isAirborne = false;
        p.isJumpAirtime = false;
      }
    }

    const isInAir = p.isAirborne || p.hopY > 0.25;

    // Damped spring-back for landing suspension squash
    if (p.squashY !== 0 || p.squashVel !== 0) {
      const squashForce = -p.squashY * 140 - p.squashVel * 14;
      p.squashVel += squashForce * dt;
      p.squashY += p.squashVel * dt;
      if (Math.abs(p.squashY) < 0.001 && Math.abs(p.squashVel) < 0.005) {
        p.squashY = 0;
        p.squashVel = 0;
      }
    }

    // Lock out drift initiation & tightening while airborne
    if (!isStunned && !isInAir && keys.hop && p.speed > 13) {
      if (!p.isDrifting && Math.abs(rawSteer) > 0) {
        p.isDrifting = true;
        p.driftDir = rawSteer > 0 ? 1 : -1;
        p.driftCharge = 0;
        p.driftLevel = 0;
      }
    } else if (p.isDrifting && !isInAir) {
      // Release drift -> trigger Mini-Turbo!
      if (p.driftLevel === 1 || p.driftLevel === 2 || p.driftLevel === 3) {
        const durations: Record<1 | 2 | 3, number> = { 1: 0.65, 2: 1.3, 3: 2.1 };
        const dur = durations[p.driftLevel];
        p.boostTimer = Math.max(p.boostTimer, dur);
        audioEngine.playBoost();
        if (p.driftLevel === 2) {
          useGameStore.getState().showNotification('SUPER MINI-TURBO!', '#f97316');
        } else if (p.driftLevel === 3) {
          useGameStore.getState().showNotification('ULTRA MINI-TURBO!!', '#c084fc');
        }
      }
      p.isDrifting = false;
      p.driftDir = 0;
      p.driftCharge = 0;
      p.driftLevel = 0;
    }

    // Charge drift only while actively drifting on the ground
    if (p.isDrifting && !isInAir) {
      const steerAlign = rawSteer === p.driftDir ? 1.35 : rawSteer === 0 ? 0.85 : 0.45;
      p.driftCharge += dt * steerAlign * spec.physics.driftGrip;
      if (p.driftCharge >= 2.6) p.driftLevel = 3;
      else if (p.driftCharge >= 1.55) p.driftLevel = 2;
      else if (p.driftCharge >= 0.65) p.driftLevel = 1;
      else p.driftLevel = 0;
    }

    // Current track sample before movement (for off-road & mud drag)
    const preClosest = findClosestOnTrack(track, p.x, p.z, p.hintIndex);
    const boostActive = p.boostTimer > 0;
    const invincibleActive = p.invincibleTimer > 0;
    const mudPenalty = liveRaceData.inMud && !boostActive && !invincibleActive;
    const offRoadPenalty = preClosest.offRoad && !boostActive && !invincibleActive;

    // Speed & Snappier Mario Kart 8 Arcade Acceleration
    let targetMax = spec.physics.maxSpeed;
    if (boostActive) targetMax += 14;
    if (invincibleActive) targetMax += 6;
    if (mudPenalty) targetMax *= 0.56;
    else if (offRoadPenalty) targetMax *= 0.62;

    const speedFrac = THREE.MathUtils.clamp(
      Math.max(0, p.speed) / Math.max(1, spec.physics.maxSpeed),
      0,
      1.35
    );

    // ================= MULTI-GEAR TRANSMISSION & RPM PHYSICS =================
    const gearRatios = selectedVehicle === 'rxking' ? GEAR_TOP_RATIOS_6 : GEAR_TOP_RATIOS_5;
    const maxGears = gearRatios.length;
    p.gear = THREE.MathUtils.clamp(p.gear, 1, maxGears);

    if (p.speed < -0.5) {
      // Reversing stays in gear 1
      p.gear = 1;
      const revRpm = THREE.MathUtils.clamp(0.14 + (Math.abs(p.speed) / 14) * 0.52, 0.14, 0.75);
      p.rpmRatio = THREE.MathUtils.lerp(p.rpmRatio, revRpm, Math.min(1, dt * 14));
    } else {
      const currentGearTop = gearRatios[p.gear - 1];
      const targetRpm = THREE.MathUtils.clamp(
        0.14 + (speedFrac / currentGearTop) * 0.86,
        0.14,
        1.0
      );
      const rpmRate = keys.gas || boostActive ? 24 : 16;
      p.rpmRatio = THREE.MathUtils.lerp(p.rpmRatio, targetRpm, Math.min(1, dt * rpmRate));

      // Tight, sensitive sequential upshift / downshift with crisp RPM snap & cooldown
      if (p.shiftCooldown <= 0 && !isStunned) {
        const downshiftThreshold = keys.brake ? 0.58 : 0.46;
        if (p.rpmRatio > 0.87 && p.gear < maxGears && (keys.gas || boostActive)) {
          p.gear += 1;
          p.shiftCutTimer = 0.06; // 60ms crisp shift-cut torque dip
          p.shiftCooldown = 0.11;
          p.rpmRatio = 0.56;
          extAudio.playGearShift?.(true);
        } else if (p.rpmRatio < downshiftThreshold && p.gear > 1) {
          p.gear -= 1;
          p.shiftCooldown = 0.11;
          p.rpmRatio = 0.74; // Aggressive rev-match blip on downshift
          extAudio.playGearShift?.(false);
        }
      }
    }

    // Power-band torque: punchier in the meat of the powerband (0.55..0.92 RPM)
    let powerBandTorque = 1.0;
    if (p.rpmRatio >= 0.55 && p.rpmRatio <= 0.92) {
      const bandMid = 0.735;
      const distFromPeak = Math.abs(p.rpmRatio - bandMid) / 0.185;
      powerBandTorque = THREE.MathUtils.lerp(1.16, 1.04, distFromPeak);
    } else if (p.rpmRatio < 0.45) {
      powerBandTorque = THREE.MathUtils.lerp(0.92, 1.0, THREE.MathUtils.clamp((p.rpmRatio - 0.14) / 0.31, 0, 1));
    }
    const shiftCutFactor = p.shiftCutTimer > 0 ? 0.22 : 1.0;

    // Punchy 1.55x launch torque in lower speeds, multiplied by powerband & shift-cut
    const launchTorque =
      speedFrac < 0.5 ? THREE.MathUtils.lerp(1.55, 1.0, speedFrac / 0.5) : 1.0;

    if (isStunned) {
      p.speed = THREE.MathUtils.lerp(p.speed, 0, Math.min(1, dt * 4.5));
    } else if (boostActive) {
      // Strong arcade turbo push (respects brief shift-cut feel)
      const boostCut = p.shiftCutTimer > 0 ? 0.55 : 1.0;
      p.speed = Math.min(
        targetMax,
        p.speed + (spec.physics.acceleration * 1.9 + 22) * boostCut * dt
      );
    } else if (keys.gas) {
      const baseAccel = mudPenalty
        ? spec.physics.acceleration * 0.55
        : offRoadPenalty
        ? spec.physics.acceleration * 0.6
        : spec.physics.acceleration * launchTorque * powerBandTorque;
      const accel = baseAccel * shiftCutFactor;
      if (p.speed < targetMax) {
        p.speed = Math.min(targetMax, p.speed + accel * dt);
      } else {
        p.speed = THREE.MathUtils.lerp(p.speed, targetMax, Math.min(1, dt * 3.5));
      }
    } else if (keys.brake) {
      if (p.speed > 0.5) {
        p.speed = Math.max(0, p.speed - spec.physics.acceleration * 1.7 * dt);
      } else {
        p.speed = Math.max(-12, p.speed - 18 * dt);
      }
    } else {
      // Natural rolling friction
      const drag = mudPenalty ? 28 : offRoadPenalty ? 24 : 11;
      if (Math.abs(p.speed) < 0.3) p.speed = 0;
      else p.speed -= Math.sign(p.speed) * drag * dt;
    }

    // Turning rate (Mario Kart style + Counter-Steer + Wet Tire Slip)
    const isWet = useGameStore.getState().weather === 'hujan';
    const isTwoWheeler = selectedVehicle === 'rxking' || selectedVehicle === 'vespa';
    const isTruck = selectedVehicle === 'truk_oleng';

    const speedFactor = THREE.MathUtils.clamp(Math.abs(p.speed) / 14, 0, 1);
    const reverseSign = p.speed >= -0.1 ? 1 : -1;
    let yawRate = 0;

    if (!isStunned && speedFactor > 0.02) {
      if (isInAir) {
        // Airborne steering lock: 0.10x tiny mid-air trim ONLY (carry momentum cleanly along launch heading!)
        yawRate = p.steer * spec.physics.handling * 0.10 * speedFactor * reverseSign;
        p.rotY += yawRate * dt;
      } else if (p.isDrifting && p.driftDir !== 0) {
        // Counter-steer: steering opposite to driftDir smoothly widens/holds arc; into driftDir tightens apex
        const isCounterSteering = rawSteer === -p.driftDir;
        const adjust = rawSteer === p.driftDir ? 1.42 : isCounterSteering ? 0.32 : 0.88;
        const wetGripScale = isWet ? 0.92 : 1.0;
        yawRate =
          p.driftDir *
          spec.physics.handling *
          0.92 *
          adjust *
          spec.physics.driftGrip *
          wetGripScale;
        p.rotY += yawRate * dt;
      } else {
        // Progressive high-speed steering stability curve (1.0 low/mid -> 0.68 near top speed)
        const highSpeedStability =
          speedFrac <= 0.45
            ? 1.0
            : THREE.MathUtils.lerp(
                1.0,
                0.68,
                THREE.MathUtils.clamp((speedFrac - 0.45) / 0.55, 0, 1)
              );
        const turnRate = spec.physics.handling * highSpeedStability;
        yawRate = p.steer * turnRate * speedFactor * reverseSign;
        p.rotY += yawRate * dt;
      }
    }

    // Tire Slip model (lateral slip angle between heading & velocity, slicker in rain, locked/damped in air & landing)
    const wetSlipBoost = isWet ? 1.48 : 1.0;
    let targetSlip = 0;
    if (isInAir) {
      targetSlip = 0;
    } else if (p.isDrifting && p.driftDir !== 0) {
      const counterMod = rawSteer === -p.driftDir ? 1.18 : 0.95;
      targetSlip = p.driftDir * 0.34 * wetSlipBoost * counterMod;
    } else if (Math.abs(yawRate) > 0.5 && p.speed > 18) {
      targetSlip =
        Math.sign(yawRate) *
        THREE.MathUtils.clamp((Math.abs(yawRate) * p.speed) / 180, 0, 0.24) *
        wetSlipBoost;
    }
    if (p.landingStabilizeTimer > 0) {
      targetSlip *= 0.35;
    }
    const slipLerpRate = isInAir
      ? 12
      : p.landingStabilizeTimer > 0
      ? 16
      : isWet
      ? 6.5
      : 9.5;
    p.slipAngle = THREE.MathUtils.lerp(p.slipAngle, targetSlip, Math.min(1, dt * slipLerpRate));
    p.slipIntensity = isInAir
      ? 0
      : THREE.MathUtils.clamp(
          (Math.abs(p.slipAngle) - 0.08) * 3.2 +
            (p.isDrifting ? 0.35 : 0) +
            (isWet && p.speed > 20 ? 0.18 : 0),
          0,
          1
        );

    // Visual front wheel steer (includes authentic counter-steer into the slide!)
    const targetVisualSteer =
      p.isDrifting && p.driftDir !== 0
        ? rawSteer === -p.driftDir
          ? -p.driftDir * 0.48
          : rawSteer === p.driftDir
          ? p.driftDir * 0.38
          : -p.slipAngle * 0.75
        : p.steer * 0.45 - p.slipAngle * 0.35;
    p.visualSteer = THREE.MathUtils.lerp(p.visualSteer, targetVisualSteer, Math.min(1, dt * 13));

    // Move along heading + lateral tire slip
    const fx = Math.sin(p.rotY);
    const fz = Math.cos(p.rotY);
    let vx = fx * p.speed;
    let vz = fz * p.speed;

    if (Math.abs(p.slipAngle) > 0.01) {
      // Outward lateral slip (right of heading is (-fz, fx))
      const slide = p.slipAngle * p.speed * 0.46;
      vx += -fz * slide;
      vz += fx * slide;
    }

    // Integrate heading + lateral tire slip + damped collision knockback
    p.x += (vx + p.knockbackVx) * dt;
    p.z += (vz + p.knockbackVz) * dt;
    const kbDecay = Math.exp(-8.5 * dt);
    p.knockbackVx *= kbDecay;
    p.knockbackVz *= kbDecay;
    if (Math.abs(p.knockbackVx) < 0.05) p.knockbackVx = 0;
    if (Math.abs(p.knockbackVz) < 0.05) p.knockbackVz = 0;

    // Project onto track for elevation, slope, wall containment, boost pads, laps
    let closest = findClosestOnTrack(track, p.x, p.z, p.hintIndex);
    p.hintIndex = closest.sampleIndex;

    // Solid Guardrail Containment & Realistic Wall Bounce Physics
    const playerRadius = VEHICLE_COLLISION_RADIUS[selectedVehicle];
    const maxLat = Math.max(2, track.wallOffset - playerRadius - 0.35);

    if (Math.abs(closest.lateralOffset) > maxLat) {
      const sign = Math.sign(closest.lateralOffset) || 1;
      const clampedLat = sign * maxLat;
      p.x = closest.point.x + closest.right.x * clampedLat;
      p.z = closest.point.z + closest.right.z * clampedLat;

      const tangentYaw = Math.atan2(closest.tangent.x, closest.tangent.z);
      let diff = tangentYaw - p.rotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;

      const absAngle = Math.abs(diff);
      const speedMag = Math.abs(p.speed);

      // Genuine inward normal bounce impulse scaled by impact angle and speed
      const bounceForce = THREE.MathUtils.clamp(
        (3.5 + speedMag * 0.34) * (0.28 + absAngle * 0.95),
        2.2,
        18.0
      );
      const outwardKb =
        p.knockbackVx * closest.right.x * sign + p.knockbackVz * closest.right.z * sign;
      if (outwardKb > 0) {
        p.knockbackVx -= closest.right.x * sign * outwardKb;
        p.knockbackVz -= closest.right.z * sign * outwardKb;
      }
      const inwardKb = -(
        p.knockbackVx * closest.right.x * sign +
        p.knockbackVz * closest.right.z * sign
      );
      if (inwardKb < bounceForce) {
        const addBounce = bounceForce - inwardKb;
        p.knockbackVx -= closest.right.x * sign * addBounce;
        p.knockbackVz -= closest.right.z * sign * addBounce;
      }

      if (absAngle > 0.55) {
        // Steep wall hit: scrub speed realistically and turn nose smoothly back along track tangent
        p.speed *= 0.65;
        p.slipAngle *= 0.35;
        p.rotY += diff * Math.min(1, dt * 11);
      } else {
        // Shallow graze: slide smoothly along guardrail with mild scrub
        const grazeScrub = THREE.MathUtils.clamp(
          1 - (0.03 + absAngle * 0.12) * Math.min(1, dt * 18),
          0.92,
          0.985
        );
        p.speed *= grazeScrub;
        p.slipAngle *= 0.65;
        p.rotY += diff * Math.min(1, dt * 7.5);
      }

      const wallImpact = THREE.MathUtils.clamp(
        (speedMag / 40) * (absAngle > 0.55 ? 0.45 + absAngle * 0.5 : 0.16 + absAngle * 0.45),
        0.14,
        0.75
      );
      liveRaceData.collisionShake = Math.max(liveRaceData.collisionShake, wallImpact);
      if (speedMag > 8) {
        liveRaceData.lastCollisionPos = {
          x: p.x + closest.right.x * sign * (playerRadius * 0.85),
          y: p.y + 0.65,
          z: p.z + closest.right.z * sign * (playerRadius * 0.85),
          time: performance.now(),
        };
      }
      if (wallImpact > 0.18 && p.collisionSfxCooldown <= 0) {
        extAudio.playCollision?.(Math.min(1, wallImpact * 0.85));
        p.collisionSfxCooldown = 0.25;
      }
    }

    // ================= SOLID TWO-WAY VEHICLE-TO-VEHICLE COLLISION =================
    const playerWeight = spec.physics.weight;
    let collidedThisFrame = false;

    for (const r of Object.values(liveRaceData.racers)) {
      if (r.isPlayer) continue;
      const dx = p.x - r.x;
      const dz = p.z - r.z;
      const distSq = dx * dx + dz * dz;
      const otherRadius = VEHICLE_COLLISION_RADIUS[r.vehicleId] ?? 1.5;
      const minDist = playerRadius + otherRadius;

      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const nx = dist > 0.0001 ? dx / dist : closest.right.x;
        const nz = dist > 0.0001 ? dz / dist : closest.right.z;
        const overlap = minDist - dist;

        const aiVx = Math.sin(r.rotationY) * r.speed;
        const aiVz = Math.cos(r.rotationY) * r.speed;
        const relVx = vx - aiVx;
        const relVz = vz - aiVz;
        const closingSpeed = -(relVx * nx + relVz * nz);
        const impactVel = Math.max(closingSpeed, overlap * 10);

        // Direction from Player toward AI projected onto track axes
        const aiLatDir = -nx * closest.right.x + -nz * closest.right.z;
        const aiFwdDir = -nx * closest.tangent.x + -nz * closest.tangent.z;

        if (invincibleActive) {
          liveRaceData.aiStuns[r.id] = Math.max(liveRaceData.aiStuns[r.id] ?? 0, 1.8);
          const prevImp = liveRaceData.aiImpulses[r.id];
          liveRaceData.aiImpulses[r.id] = {
            lat: (prevImp?.lat ?? 0) + (aiLatDir >= 0 ? 1 : -1) * 6.5,
            speedDelta: (prevImp?.speedDelta ?? 0) - 10,
          };
          const impactStrength = THREE.MathUtils.clamp(0.55 + impactVel * 0.03, 0.55, 1.0);
          liveRaceData.collisionShake = Math.max(liveRaceData.collisionShake, impactStrength);
          liveRaceData.lastCollisionPos = {
            x: (p.x + r.x) * 0.5,
            y: p.y + 0.8,
            z: (p.z + r.z) * 0.5,
            time: performance.now(),
          };
          if (p.collisionSfxCooldown <= 0) {
            extAudio.playCollision?.(impactStrength);
            p.collisionSfxCooldown = 0.25;
          }
          continue;
        }

        const otherWeight = VEHICLES[r.vehicleId]?.physics.weight ?? 1.0;
        const totalWeight = playerWeight + otherWeight;
        const playerShare = otherWeight / totalWeight;
        const aiShare = playerWeight / totalWeight;

        // 1. Hard positional separation (zero clipping/overlapping)
        const sepBoost = Math.min(1.0, playerShare + 0.22);
        p.x += nx * overlap * sepBoost;
        p.z += nz * overlap * sepBoost;
        collidedThisFrame = true;

        // 2. Elastic momentum transfer (restitution e = 0.52)
        const restitution = 0.52;
        const impulseMag = (1 + restitution) * impactVel;

        // Lateral knockback recoil on player
        const playerKb = Math.min(16, impulseMag * playerShare * 0.55);
        p.knockbackVx += nx * playerKb;
        p.knockbackVz += nz * playerKb;

        // Longitudinal speed exchange based on contact angle vs player heading
        const normalDotFwd = nx * fx + nz * fz;
        const normalDotRight = nx * -fz + nz * fx;
        if (normalDotFwd < -0.22) {
          // Player hit AI from behind -> player loses momentum
          p.speed = Math.max(
            2,
            p.speed + normalDotFwd * Math.max(4, impactVel) * playerShare * 0.62
          );
        } else if (normalDotFwd > 0.22) {
          // AI bumped player from behind -> small forward shove
          p.speed = Math.min(
            targetMax + 4,
            p.speed + normalDotFwd * Math.max(2, impactVel) * playerShare * 0.32
          );
        } else {
          // Side-to-side body rub -> slight speed scrub & tactile yaw jolt
          p.speed *= 1 - 0.055 * playerShare;
          p.rotY += normalDotRight * Math.min(0.12, (impactVel * 0.008 + overlap * 0.04) * playerShare);
        }

        // 3. Two-way knockback impulse written to AI so AI physically recoils!
        const latSign = Math.abs(aiLatDir) > 0.12 ? Math.sign(aiLatDir) : aiLatDir >= 0 ? 1 : -1;
        const latImpulse =
          latSign * Math.max(2.6, overlap * 3.2 + impactVel * 0.42) * (0.65 + aiShare * 0.75);
        const speedDelta =
          (aiFwdDir * Math.max(3, impactVel) * 0.48 - Math.abs(aiLatDir) * 3.2) * aiShare;
        const prevImp = liveRaceData.aiImpulses[r.id];
        liveRaceData.aiImpulses[r.id] = {
          lat: (prevImp?.lat ?? 0) + latImpulse,
          speedDelta: (prevImp?.speedDelta ?? 0) + speedDelta,
        };

        // 4. Camera impact shake + collision SFX (0.25s cooldown)
        const impactStrength = THREE.MathUtils.clamp(
          impactVel / 17 + overlap * 0.38,
          0.22,
          1.0
        );
        liveRaceData.collisionShake = Math.max(
          liveRaceData.collisionShake,
          Math.min(1, impactStrength)
        );
        liveRaceData.lastCollisionPos = {
          x: (p.x + r.x) * 0.5,
          y: p.y + 0.8,
          z: (p.z + r.z) * 0.5,
          time: performance.now(),
        };
        if (p.collisionSfxCooldown <= 0) {
          extAudio.playCollision?.(impactStrength);
          p.collisionSfxCooldown = 0.25;
        }
      }
    }

    // Re-clamp inside track walls if a kart-to-kart push nudged player past the barrier
    if (collidedThisFrame) {
      closest = findClosestOnTrack(track, p.x, p.z, p.hintIndex);
      p.hintIndex = closest.sampleIndex;
      if (Math.abs(closest.lateralOffset) > maxLat) {
        const sign = Math.sign(closest.lateralOffset) || 1;
        const clampedLat = sign * maxLat;
        p.x = closest.point.x + closest.right.x * clampedLat;
        p.z = closest.point.z + closest.right.z * clampedLat;
        const outwardKb =
          p.knockbackVx * closest.right.x * sign + p.knockbackVz * closest.right.z * sign;
        if (outwardKb > 0) {
          p.knockbackVx -= closest.right.x * sign * (outwardKb + 2.5);
          p.knockbackVz -= closest.right.z * sign * (outwardKb + 2.5);
        }
      }
    }

    // Smooth banked elevation (matching +0.06 elevated asphalt ribbon, zero step-snaps & zero sinking!)
    const roadTopY = closest.surfaceY + 0.08;
    const lerpedY = THREE.MathUtils.lerp(p.y, roadTopY, 1 - Math.exp(-22 * dt));
    p.y = Math.max(roadTopY - 0.02, lerpedY);
    p.bankAngle = THREE.MathUtils.lerp(p.bankAngle, closest.bankAngle, Math.min(1, dt * 10));
    const headingDotTangent = fx * closest.tangent.x + fz * closest.tangent.z;
    const slopePitch = -closest.tangent.y * headingDotTangent * 0.85;

    const longAccel = (p.speed - p.prevSpeed) / Math.max(dt, 0.001);
    p.prevSpeed = p.speed;
    // Controlled realistic weight transfer pitch (subtle squat on accel/boost, gentle dive on brake)
    const targetWeightPitch = THREE.MathUtils.clamp(
      -longAccel * 0.001 - (boostActive ? 0.028 : 0),
      -0.048,
      0.042
    );
    p.weightPitch = THREE.MathUtils.lerp(p.weightPitch, targetWeightPitch, Math.min(1, dt * 9));
    const airPitch = p.isAirborne || p.hopY > 0.2
      ? THREE.MathUtils.clamp(-p.airVelY * 0.036, -0.38, 0.22)
      : 0;
    p.pitch = THREE.MathUtils.lerp(
      p.pitch,
      slopePitch + p.weightPitch + airPitch,
      Math.min(1, dt * 10)
    );

    // Visual body rear-end step-out yaw + Weight Transfer Roll + Road Banking Tilt
    const targetVisualYaw = p.isDrifting
      ? p.driftDir * 0.28 + p.slipAngle * 0.45
      : p.slipAngle * 0.55 + p.steer * 0.04;
    p.visualYaw = THREE.MathUtils.lerp(p.visualYaw, targetVisualYaw, Math.min(1, dt * 10));

    // Lateral G-force roll: 2-wheelers lean INWARD into turns, 3/4-wheelers & Truk Oleng roll OUTWARD!
    const latG = THREE.MathUtils.clamp((yawRate * p.speed) / 65, -1.4, 1.4);
    const targetWeightRoll = isTwoWheeler
      ? -latG * 0.26 // Lean inward into turn
      : latG * (isTruck ? 0.145 : 0.085); // Roll outward (extra "oleng" on Truk Oleng!)
    p.weightRoll = THREE.MathUtils.lerp(p.weightRoll, targetWeightRoll, Math.min(1, dt * 8.5));
    const bankRoll = p.isAirborne ? p.bankAngle * headingDotTangent * 0.4 : p.bankAngle * headingDotTangent;
    p.roll = p.weightRoll + bankRoll;

    p.wheelSpin += p.speed * dt * 2.8;

    // Boost Pad detection
    if (p.boostPadCooldown <= 0) {
      for (const pad of track.boostPads) {
        let dtPad = Math.abs(closest.t - pad.t);
        if (dtPad > 0.5) dtPad = 1 - dtPad;
        if (dtPad < 0.014) {
          const padLat = pad.lateralOffset * (track.roadWidth * 0.5);
          if (Math.abs(closest.lateralOffset - padLat) < 2.9) {
            p.boostTimer = Math.max(p.boostTimer, 1.55);
            p.boostPadCooldown = 0.65;
            audioEngine.playBoost();
            break;
          }
        }
      }
    }

    // Wrong-way detection
    const wrongWay = headingDotTangent < -0.35 && p.speed > 4;

    // Anti-cheat Lap & Checkpoint counting
    const curT = closest.t;
    if (curT > 0.42 && curT < 0.82) {
      p.passedHalfway = true;
    }

    if (p.passedHalfway && p.prevT > 0.7 && curT < 0.28) {
      // Completed a valid lap!
      const lapMs = p.raceTimeMs - p.currentLapStartMs;
      if (p.bestLapMs === null || lapMs < p.bestLapMs) {
        p.bestLapMs = lapMs;
      }
      p.currentLapStartMs = p.raceTimeMs;
      p.passedHalfway = false;
      p.lap += 1;

      if (p.lap > trackSpec.laps) {
        p.finished = true;
        p.lap = trackSpec.laps;
        audioEngine.playFinish();

        const playerRec = liveRaceData.racers['player'];
        if (playerRec) {
          playerRec.finished = true;
          playerRec.finishTime = p.raceTimeMs;
          playerRec.lap = trackSpec.laps;
          playerRec.totalProgress = trackSpec.laps + 1;
        }
        const store = useGameStore.getState();
        store.recomputePositions();
        store.updateHud({
          lap: trackSpec.laps,
          raceTimeMs: p.raceTimeMs,
          bestLapMs: p.bestLapMs,
        });
        store.setPhase('finished');
      } else {
        const isFinal = p.lap === trackSpec.laps;
        audioEngine.playLap(isFinal);
        useGameStore
          .getState()
          .showNotification(
            isFinal ? 'LAP TERAKHIR! GAS POLL!' : `LAP ${p.lap} / ${trackSpec.laps}`,
            isFinal ? '#ef4444' : '#fbbf24'
          );
      }
    }
    p.prevT = curT;

    // Apply transform directly to Three.js group at 60fps
    if (groupRef.current) {
      groupRef.current.position.set(p.x, p.y + p.hopY, p.z);
      groupRef.current.rotation.set(p.pitch, p.rotY + p.visualYaw, p.roll, 'YXZ');
      groupRef.current.scale.set(
        1 - p.squashY * 0.45,
        1 + p.squashY,
        1 - p.squashY * 0.3
      );
    }

    // Update 60fps shared liveRaceData
    liveRaceData.playerPos.x = p.x;
    liveRaceData.playerPos.y = p.y;
    liveRaceData.playerPos.z = p.z;
    liveRaceData.playerRotY = p.rotY;
    liveRaceData.playerSpeed = p.speed;
    liveRaceData.playerSteer = p.steer;
    liveRaceData.playerDriftLevel = p.driftLevel;
    liveRaceData.playerBoost = p.boostTimer;
    liveRaceData.playerRoll = p.roll;
    liveRaceData.playerPitch = p.pitch;
    liveRaceData.playerHopY = p.hopY;
    liveRaceData.playerBankAngle = p.bankAngle;
    liveRaceData.playerSlipIntensity = p.slipIntensity;
    liveRaceData.playerAirborne = p.isAirborne || p.hopY > 0.35;
    liveRaceData.playerBraking = keys.brake && !keys.gas && p.speed > 2;

    const effectiveT = p.lap === 1 && !p.passedHalfway && curT > 0.72 ? curT - 1 : curT;
    const totalProgress = p.finished ? trackSpec.laps + 1 : (p.lap - 1) + effectiveT;

    liveRaceData.racers['player'] = {
      id: 'player',
      name: 'Kamu',
      vehicleId: selectedVehicle,
      isPlayer: true,
      x: p.x,
      y: p.y,
      z: p.z,
      rotationY: p.rotY,
      speed: p.speed,
      lap: p.lap,
      trackProgress: curT,
      totalProgress,
      position: liveRaceData.racers['player']?.position ?? 6,
      finished: p.finished,
      finishTime: p.finished ? p.raceTimeMs : null,
      stunTimer: p.stunTimer,
      invincibleTimer: p.invincibleTimer,
    };

    // Audio engine synthesis update (driven by live transmission RPM, throttle load & gear)
    const speedRatio = THREE.MathUtils.clamp(Math.abs(p.speed) / spec.physics.maxSpeed, 0, 1.4);
    const throttleLoad = isStunned
      ? 0.08
      : boostActive
      ? 1.0
      : keys.gas
      ? p.shiftCutTimer > 0
        ? 0.22
        : 1.0
      : 0.12;
    extAudio.updateEngine(
      speedRatio,
      p.isDrifting,
      boostActive,
      selectedVehicle,
      p.rpmRatio,
      throttleLoad,
      p.gear
    );

    // Lockstep camera sync immediately after writing groupRef & liveRaceData on the EXACT SAME FRAME!
    liveRaceData.syncCamera?.(state.camera, state.clock.elapsedTime, dt);

    // Sync lightweight visual props ONLY when discrete VFX change (eliminates 30Hz React re-render stutters in TPP!)
    p.visualTimer += dt;
    const isFppNow = useGameStore.getState().cameraMode === 'fpp';
    const discreteChanged =
      visual.isDrifting !== p.isDrifting ||
      visual.driftLevel !== p.driftLevel ||
      visual.boostActive !== boostActive ||
      visual.invincible !== invincibleActive;
    const needsContinuousSync = isFppNow || Math.abs(p.stunSpin) > 0.02;

    if (discreteChanged || (needsContinuousSync && p.visualTimer >= 0.05)) {
      p.visualTimer = 0;
      const speedKmh = Math.round(Math.abs(p.speed) * 3.4);
      setVisual({
        steerAngle: p.visualSteer,
        wheelSpin: p.wheelSpin,
        isDrifting: p.isDrifting,
        driftLevel: p.driftLevel,
        boostActive,
        invincible: invincibleActive,
        stunSpin: p.stunSpin,
        speedKmh,
        rpmRatio: p.rpmRatio,
        slipIntensity: p.slipIntensity,
      });
    }

    // Throttle Zustand HUD updates to ~20Hz
    p.hudTimer += dt;
    if (p.hudTimer >= 0.05) {
      p.hudTimer = 0;
      const speedKmh = Math.round(Math.abs(p.speed) * 3.4);
      const maxSpeedKmh = Math.round(spec.physics.maxSpeed * 3.4);
      useGameStore.getState().updateHud({
        speedKmh,
        maxSpeedKmh,
        rpmRatio: p.rpmRatio,
        gear: p.gear,
        steerInput: p.steer,
        isDrifting: p.isDrifting,
        driftLevel: p.driftLevel,
        driftCharge: Math.min(1, p.driftCharge / 2.6),
        boostTimer: p.boostTimer,
        wrongWay,
        offRoad: closest.offRoad,
        lap: p.lap,
        totalLaps: trackSpec.laps,
        raceTimeMs: p.raceTimeMs,
        bestLapMs: p.bestLapMs,
        currentLapStartMs: p.currentLapStartMs,
        stunTimer: p.stunTimer,
        invincibleTimer: p.invincibleTimer,
        fppRoll: p.roll,
        fppPitch: p.pitch,
      });
    }
  });

  const isFpp = cameraMode === 'fpp';

  return (
    <group ref={groupRef}>
      <VehicleModel
        vehicleId={selectedVehicle}
        steerAngle={visual.steerAngle}
        wheelSpin={visual.wheelSpin}
        isDrifting={visual.isDrifting}
        driftLevel={visual.driftLevel}
        boostActive={visual.boostActive}
        invincible={visual.invincible}
        stunSpin={visual.stunSpin}
        isFppHidden={isFpp}
        slipIntensity={visual.slipIntensity}
      />
      {isFpp && (
        <FPPCockpit
          vehicleId={selectedVehicle}
          steerAngle={visual.steerAngle}
          speedKmh={visual.speedKmh}
          rpmRatio={visual.rpmRatio}
          boostActive={visual.boostActive}
          driftLevel={visual.driftLevel}
        />
      )}
    </group>
  );
};
