import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TRACKS, TrackId, VEHICLES } from '../types/game';
import { liveRaceData, useGameStore } from '../store/gameStore';
import {
  findClosestOnTrack,
  getStartGridTransform,
  getTrackData,
} from '../tracks/trackMath';
import { FPPCockpit, VehicleModel } from './VehicleModel';
import { audioEngine } from './AudioEngine';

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

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const p = physRef.current;
    const keys = keysRef.current;

    if (phase === 'paused' || phase === 'menu') {
      audioEngine.updateEngine(0, false, false, selectedVehicle);
      return;
    }

    if (phase === 'countdown') {
      // Allow revving engine during countdown
      const rev = keys.gas ? 0.42 : 0.06;
      audioEngine.updateEngine(rev, false, false, selectedVehicle);
      if (groupRef.current) {
        groupRef.current.position.set(p.x, p.y, p.z);
        groupRef.current.rotation.set(0, p.rotY, 0);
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
      audioEngine.updateEngine(0.05, false, false, selectedVehicle);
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
      p.hopY = 0;
      p.airVelY = 0;
      p.isAirborne = false;
      p.isJumpAirtime = false;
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

    const isStunned = p.stunTimer > 0;
    if (isStunned) {
      p.stunTimer = Math.max(0, p.stunTimer - dt);
      p.stunSpin += dt * 11.5;
    } else if (Math.abs(p.stunSpin) > 0.01) {
      p.stunSpin = THREE.MathUtils.lerp(p.stunSpin, 0, Math.min(1, dt * 12));
    } else {
      p.stunSpin = 0;
    }

    // Steering input (+1 = left, -1 = right)
    const rawSteer = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
    p.steer = THREE.MathUtils.lerp(p.steer, isStunned ? 0 : rawSteer, Math.min(1, dt * 11));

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

    if (!isStunned && !p.isAirborne && keys.hop && p.speed > 13) {
      if (!p.isDrifting && Math.abs(rawSteer) > 0) {
        p.isDrifting = true;
        p.driftDir = rawSteer > 0 ? 1 : -1;
        p.driftCharge = 0;
        p.driftLevel = 0;
      }
    } else if (p.isDrifting) {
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

    // Charge drift while actively drifting
    if (p.isDrifting) {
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
      1
    );
    // Punchy 1.65x launch torque below 50% top speed, tapering smoothly to 1.0x
    const launchTorque =
      speedFrac < 0.5 ? THREE.MathUtils.lerp(1.65, 1.0, speedFrac / 0.5) : 1.0;

    if (isStunned) {
      p.speed = THREE.MathUtils.lerp(p.speed, 0, Math.min(1, dt * 4.5));
    } else if (boostActive) {
      // Strong arcade turbo push
      p.speed = Math.min(targetMax, p.speed + (spec.physics.acceleration * 1.9 + 22) * dt);
    } else if (keys.gas) {
      const accel = mudPenalty
        ? spec.physics.acceleration * 0.55
        : offRoadPenalty
        ? spec.physics.acceleration * 0.6
        : spec.physics.acceleration * launchTorque;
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
      if (p.isDrifting && p.driftDir !== 0) {
        // Counter-steer: steering opposite to driftDir smoothly widens/holds arc; into driftDir tightens apex
        const isCounterSteering = rawSteer === -p.driftDir;
        const adjust = rawSteer === p.driftDir ? 1.42 : isCounterSteering ? 0.32 : 0.88;
        const wetGripScale = isWet ? 0.92 : 1.0;
        yawRate = p.driftDir * spec.physics.handling * 0.92 * adjust * spec.physics.driftGrip * wetGripScale;
        p.rotY += yawRate * dt;
      } else {
        const turnRate = spec.physics.handling * (1.0 - Math.min(0.22, p.speed / 120));
        yawRate = p.steer * turnRate * speedFactor * reverseSign;
        p.rotY += yawRate * dt;
      }
    }

    // Tire Slip model (lateral slip angle between heading & velocity, slicker in rain)
    const wetSlipBoost = isWet ? 1.48 : 1.0;
    let targetSlip = 0;
    if (p.isDrifting && p.driftDir !== 0) {
      const counterMod = rawSteer === -p.driftDir ? 1.18 : 0.95;
      targetSlip = p.driftDir * 0.34 * wetSlipBoost * counterMod;
    } else if (Math.abs(yawRate) > 0.5 && p.speed > 18) {
      targetSlip = Math.sign(yawRate) * THREE.MathUtils.clamp((Math.abs(yawRate) * p.speed) / 180, 0, 0.24) * wetSlipBoost;
    }
    p.slipAngle = THREE.MathUtils.lerp(p.slipAngle, targetSlip, Math.min(1, dt * (isWet ? 6.5 : 9.5)));
    p.slipIntensity = THREE.MathUtils.clamp(
      (Math.abs(p.slipAngle) - 0.08) * 3.2 + (p.isDrifting ? 0.35 : 0) + (isWet && p.speed > 20 ? 0.18 : 0),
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

    p.x += vx * dt;
    p.z += vz * dt;

    // Project onto track for elevation, slope, wall containment, boost pads, laps
    const closest = findClosestOnTrack(track, p.x, p.z, p.hintIndex);
    p.hintIndex = closest.sampleIndex;

    // Wall containment with smooth bounce & alignment
    if (closest.beyondWall) {
      const sign = Math.sign(closest.lateralOffset) || 1;
      const clampedLat = sign * (track.wallOffset - 0.18);
      p.x = closest.point.x + closest.right.x * clampedLat;
      p.z = closest.point.z + closest.right.z * clampedLat;
      p.speed *= 0.84;

      // Gently nudge heading back toward track tangent so scraping walls feels smooth
      const tangentYaw = Math.atan2(closest.tangent.x, closest.tangent.z);
      let diff = tangentYaw - p.rotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.rotY += diff * Math.min(1, dt * 4.5);
    }

    // Kart-to-Kart bump collision against AI racers
    const playerWeight = spec.physics.weight;
    for (const r of Object.values(liveRaceData.racers)) {
      if (r.isPlayer) continue;
      const dx = p.x - r.x;
      const dz = p.z - r.z;
      const distSq = dx * dx + dz * dz;
      const minDist = 2.15;
      if (distSq > 0.0001 && distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const overlap = minDist - dist;
        const nx = dx / dist;
        const nz = dz / dist;

        if (invincibleActive) {
          liveRaceData.aiStuns[r.id] = Math.max(liveRaceData.aiStuns[r.id] ?? 0, 1.8);
        } else {
          const otherWeight = VEHICLES[r.vehicleId]?.physics.weight ?? 1.0;
          const pushRatio = otherWeight / (playerWeight + otherWeight);
          p.x += nx * overlap * pushRatio * 1.15;
          p.z += nz * overlap * pushRatio * 1.15;
          p.speed *= 0.95;
        }
      }
    }

    // Smooth banked elevation, slope pitch, airtime pitch & Weight Transfer
    p.y = THREE.MathUtils.lerp(p.y, closest.surfaceY, Math.min(1, dt * 16));
    p.bankAngle = THREE.MathUtils.lerp(p.bankAngle, closest.bankAngle, Math.min(1, dt * 10));
    const headingDotTangent = fx * closest.tangent.x + fz * closest.tangent.z;
    const slopePitch = -closest.tangent.y * headingDotTangent * 0.85;

    const longAccel = (p.speed - p.prevSpeed) / Math.max(dt, 0.001);
    p.prevSpeed = p.speed;
    // Negative pitch = nose up (squat back on accel/boost or jump ascent); Positive pitch = nose down
    const targetWeightPitch = THREE.MathUtils.clamp(
      -longAccel * 0.0022 - (boostActive ? 0.055 : 0),
      -0.11,
      0.095
    );
    p.weightPitch = THREE.MathUtils.lerp(p.weightPitch, targetWeightPitch, Math.min(1, dt * 8));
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

    // Audio engine synthesis update
    const speedRatio = THREE.MathUtils.clamp(Math.abs(p.speed) / spec.physics.maxSpeed, 0, 1.4);
    audioEngine.updateEngine(speedRatio, p.isDrifting, boostActive, selectedVehicle);

    // Sync lightweight visual props at ~30Hz
    p.visualTimer += dt;
    if (p.visualTimer >= 0.033) {
      p.visualTimer = 0;
      const speedKmh = Math.round(Math.abs(p.speed) * 3.4);
      const rpmRatio = THREE.MathUtils.clamp(
        0.15 + (Math.abs(p.speed) / (spec.physics.maxSpeed * 1.15)) * 0.85,
        0,
        1
      );
      setVisual({
        steerAngle: p.visualSteer,
        wheelSpin: p.wheelSpin,
        isDrifting: p.isDrifting,
        driftLevel: p.driftLevel,
        boostActive,
        invincible: invincibleActive,
        stunSpin: p.stunSpin,
        speedKmh,
        rpmRatio,
        slipIntensity: p.slipIntensity,
      });
    }

    // Throttle Zustand HUD updates to ~20Hz
    p.hudTimer += dt;
    if (p.hudTimer >= 0.05) {
      p.hudTimer = 0;
      const speedKmh = Math.round(Math.abs(p.speed) * 3.4);
      const maxSpeedKmh = Math.round(spec.physics.maxSpeed * 3.4);
      const rpmRatio = THREE.MathUtils.clamp(
        0.12 + (Math.abs(p.speed) / (spec.physics.maxSpeed * 1.15)) * 0.88,
        0,
        1
      );
      useGameStore.getState().updateHud({
        speedKmh,
        maxSpeedKmh,
        rpmRatio,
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
