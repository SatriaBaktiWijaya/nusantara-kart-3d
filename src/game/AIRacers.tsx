import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveRaceData, useGameStore } from '../store/gameStore';
import { getStartGridTransform, getTrackData } from '../tracks/trackMath';
import { TRACKS, TrackId, VEHICLES, VehicleId } from '../types/game';
import { VehicleModel } from './VehicleModel';

interface AIRacerConfig {
  id: string;
  name: string;
  vehicleId: VehicleId;
  slotIndex: number;
}

interface AISimState {
  id: string;
  name: string;
  vehicleId: VehicleId;
  t: number;
  lap: number;
  crossedStart: boolean;
  maxTThisLap: number;
  speed: number;
  lateral: number;
  preferredLane: number;
  weavePhase: number;
  weaveSpeed: number;
  skill: number;
  wheelSpin: number;
  steerAngle: number;
  isDrifting: boolean;
  boostTimer: number;
  stunSpin: number;
  recoilLatOffset: number;
  recoilLatVel: number;
  recoilRoll: number;
  finished: boolean;
  finishTime: number | null;
  raceElapsedMs: number;
}

const VEHICLE_COLLISION_RADIUS: Record<VehicleId, number> = {
  rxking: 1.1,
  vespa: 1.1,
  bajaj: 1.35,
  kijang: 1.65,
  angkot: 1.65,
  truk_oleng: 1.95,
};

const LANE_OFFSETS = [-0.46, 0.44, -0.22, 0.24, 0.0];
const SKILL_PROFILES = [1.02, 0.99, 0.96, 0.93, 0.9];

const _upVec = new THREE.Vector3(0, 1, 0);
const _rightVec = new THREE.Vector3();
const _posVec = new THREE.Vector3();
const _tanVec = new THREE.Vector3();

export const AIRacers: React.FC<{ trackId: TrackId }> = ({ trackId }) => {
  const raceId = useGameStore((s) => s.raceId);
  const track = useMemo(() => getTrackData(trackId), [trackId]);
  const totalLaps = TRACKS[trackId].laps;

  // Snapshot the 5 AI racers whenever a new race starts
  const aiConfigs = useMemo<AIRacerConfig[]>(() => {
    const allRacers = Object.values(useGameStore.getState().racers);
    return allRacers
      .filter((r) => !r.isPlayer)
      .sort((a, b) => a.id.localeCompare(b.id))
      .slice(0, 5)
      .map((r, idx) => ({
        id: r.id,
        name: r.name,
        vehicleId: r.vehicleId,
        slotIndex: idx, // AI takes grid slots 0..4; player takes slot 5
      }));
  }, [raceId, trackId]);

  const groupRefs = useRef<Array<THREE.Group | null>>([]);
  const spinGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const simRef = useRef<AISimState[]>([]);
  const posSyncTimerRef = useRef(0);
  const vfxSyncTimerRef = useRef(0);

  const [visualFlags, setVisualFlags] = useState<
    Array<{ isDrifting: boolean; boostActive: boolean; steerAngle: number }>
  >(() =>
    Array.from({ length: 5 }, () => ({
      isDrifting: false,
      boostActive: false,
      steerAngle: 0,
    }))
  );

  // Initialize AI positions on starting grid slots 0..4
  useEffect(() => {
    const halfRoad = track.roadWidth * 0.5;
    const states: AISimState[] = aiConfigs.map((cfg, idx) => {
      const start = getStartGridTransform(track, cfg.slotIndex);
      const startLateral = (cfg.slotIndex % 2 === 0 ? -1 : 1) * 3.1;
      const preferredLane =
        LANE_OFFSETS[idx % LANE_OFFSETS.length] * (halfRoad - 2.2);

      const state: AISimState = {
        id: cfg.id,
        name: cfg.name,
        vehicleId: cfg.vehicleId,
        t: start.t,
        lap: 1,
        crossedStart: false,
        maxTThisLap: 0,
        speed: 0,
        lateral: startLateral,
        preferredLane,
        weavePhase: idx * 1.37,
        weaveSpeed: 0.45 + idx * 0.08,
        skill: SKILL_PROFILES[idx % SKILL_PROFILES.length],
        wheelSpin: 0,
        steerAngle: 0,
        isDrifting: false,
        boostTimer: 0,
        stunSpin: 0,
        recoilLatOffset: 0,
        recoilLatVel: 0,
        recoilRoll: 0,
        finished: false,
        finishTime: null,
        raceElapsedMs: 0,
      };

      // Place mesh immediately
      const grp = groupRefs.current[idx];
      if (grp) {
        grp.position.copy(start.position);
        grp.rotation.set(0, start.rotationY, 0);
      }
      const spinGrp = spinGroupRefs.current[idx];
      if (spinGrp) {
        spinGrp.rotation.set(0, 0, 0);
      }

      // Seed liveRaceData
      liveRaceData.racers[cfg.id] = {
        id: cfg.id,
        name: cfg.name,
        vehicleId: cfg.vehicleId,
        isPlayer: false,
        x: start.position.x,
        y: start.position.y,
        z: start.position.z,
        rotationY: start.rotationY,
        speed: 0,
        lap: 1,
        trackProgress: start.t,
        totalProgress: start.t > 0.5 ? start.t - 1 : start.t,
        position: idx + 1,
        finished: false,
        finishTime: null,
        stunTimer: 0,
        invincibleTimer: 0,
      };

      return state;
    });

    simRef.current = states;
    posSyncTimerRef.current = 0;
    vfxSyncTimerRef.current = 0;
  }, [aiConfigs, track, raceId]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const phase = useGameStore.getState().phase;
    const states = simRef.current;
    if (states.length === 0) return;

    const halfRoad = track.roadWidth * 0.5;
    const maxLateral = halfRoad - 1.65;
    const sampleCount = track.samples.length;
    const playerTelemetry = liveRaceData.racers['player'];
    const playerProgress = playerTelemetry ? playerTelemetry.totalProgress : 0;

    let anyFlagChanged = false;

    // Pass 1: Advance AI physics, consume collision impulses from Player
    for (let i = 0; i < states.length; i++) {
      const ai = states[i];
      const spec = VEHICLES[ai.vehicleId];

      if (phase === 'racing') {
        ai.raceElapsedMs += dt * 1000;

        // Check & tick stun from items/hazards
        let stunTimer = liveRaceData.aiStuns[ai.id] ?? 0;
        if (stunTimer > 0) {
          stunTimer = Math.max(0, stunTimer - dt);
          liveRaceData.aiStuns[ai.id] = stunTimer;
        }

        // Consume two-way collision knockback impulse written by PlayerKart
        const impulse = liveRaceData.aiImpulses[ai.id];
        if (impulse) {
          const clampedLat = THREE.MathUtils.clamp(impulse.lat, -9, 9);
          ai.recoilLatVel += clampedLat * 4.4;
          ai.lateral = THREE.MathUtils.clamp(
            ai.lateral + clampedLat * 0.32,
            -maxLateral,
            maxLateral
          );
          ai.speed = Math.max(
            4,
            ai.speed + THREE.MathUtils.clamp(impulse.speedDelta, -14, 8)
          );
          ai.recoilRoll = THREE.MathUtils.clamp(
            ai.recoilRoll + clampedLat * 0.085,
            -0.36,
            0.36
          );
          delete liveRaceData.aiImpulses[ai.id];
        }

        // Damped spring recovery for lateral collision recoil
        if (Math.abs(ai.recoilLatOffset) > 0.002 || Math.abs(ai.recoilLatVel) > 0.01) {
          const springForce = -ai.recoilLatOffset * 26 - ai.recoilLatVel * 7.2;
          ai.recoilLatVel += springForce * dt;
          ai.recoilLatOffset = THREE.MathUtils.clamp(
            ai.recoilLatOffset + ai.recoilLatVel * dt,
            -2.4,
            2.4
          );
          ai.lateral = THREE.MathUtils.clamp(
            ai.lateral + ai.recoilLatVel * dt * 0.34,
            -maxLateral,
            maxLateral
          );
        } else {
          ai.recoilLatOffset = 0;
          ai.recoilLatVel = 0;
        }
        ai.recoilRoll = THREE.MathUtils.damp(ai.recoilRoll, 0, 7.5, dt);

        if (ai.boostTimer > 0) {
          ai.boostTimer = Math.max(0, ai.boostTimer - dt);
        }

        // Look ahead along track samples for corner curvature
        const curSampleIdx = Math.floor(ai.t * sampleCount) % sampleCount;
        const lookAheadIdx = (curSampleIdx + 6) % sampleCount;
        const curSample = track.samples[curSampleIdx];
        const aheadSample = track.samples[lookAheadIdx];
        const cornerCurvature = Math.max(
          curSample.curvature,
          aheadSample.curvature
        );

        // Compute target speed with cornering slowdown + gentle rubber-banding
        const baseMaxSpeed = spec.physics.maxSpeed * 0.94 * ai.skill;
        const cornerFactor = THREE.MathUtils.clamp(
          1 - cornerCurvature * 1.45,
          0.68,
          1.0
        );

        const aiProgress = ai.crossedStart
          ? ai.lap - 1 + ai.t
          : ai.t > 0.5
          ? ai.t - 1
          : ai.t;
        const progressDiff = aiProgress - playerProgress;

        // Gentle rubber-banding so packs stay competitive without feeling cheap
        let rubberBand = 1.0;
        if (!ai.finished && playerTelemetry && !playerTelemetry.finished) {
          if (progressDiff < -0.1) {
            rubberBand = THREE.MathUtils.clamp(
              1 + (-progressDiff - 0.1) * 0.35,
              1.0,
              1.11
            );
          } else if (progressDiff > 0.12) {
            rubberBand = THREE.MathUtils.clamp(
              1 - (progressDiff - 0.12) * 0.28,
              0.89,
              1.0
            );
          }
        }

        let targetSpeed = baseMaxSpeed * cornerFactor * rubberBand;
        if (ai.boostTimer > 0) {
          targetSpeed *= 1.24;
        }
        if (ai.finished) {
          targetSpeed = baseMaxSpeed * 0.65;
        }
        if (stunTimer > 0) {
          targetSpeed = Math.min(targetSpeed * 0.22, 7);
        }

        const accelRate =
          targetSpeed > ai.speed
            ? spec.physics.acceleration * 0.65
            : 26;
        ai.speed = THREE.MathUtils.damp(
          ai.speed,
          targetSpeed,
          accelRate * 0.12,
          dt
        );

        // Advance spline parameter t
        const prevT = ai.t;
        const deltaT = (ai.speed * dt) / track.length;
        ai.t = (ai.t + deltaT) % 1;

        // Lap counting (handles starting grid slightly behind t=0)
        if (!ai.crossedStart) {
          if (prevT > 0.8 && ai.t < 0.2) {
            ai.crossedStart = true;
            ai.maxTThisLap = ai.t;
          }
        } else {
          if (ai.t > ai.maxTThisLap && ai.t < 0.95) {
            ai.maxTThisLap = ai.t;
          }
          if (prevT > 0.82 && ai.t < 0.18 && ai.maxTThisLap > 0.65) {
            ai.lap += 1;
            ai.maxTThisLap = 0;
            if (ai.lap > totalLaps && !ai.finished) {
              ai.finished = true;
              ai.finishTime = ai.raceElapsedMs;
            }
          }
        }

        // Boost pad check
        for (let b = 0; b < track.boostPads.length; b++) {
          const pad = track.boostPads[b];
          const dtPad = Math.abs(ai.t - pad.t);
          if (dtPad < 0.008) {
            const padLateral = pad.lateralOffset * halfRoad;
            if (Math.abs(ai.lateral - padLateral) < 2.6) {
              ai.boostTimer = Math.max(ai.boostTimer, 1.25);
            }
          }
        }

        // Dynamic lane preference + gentle weaving + overtaking avoidance
        ai.weavePhase += dt * ai.weaveSpeed;
        let desiredLateral =
          ai.preferredLane + Math.sin(ai.weavePhase) * 1.45;

        // Overtake around nearby slower racers (including player)
        const myPos = track.curve.getPointAt(ai.t);
        for (const other of Object.values(liveRaceData.racers)) {
          if (other.id === ai.id) continue;
          const dx = other.x - myPos.x;
          const dz = other.z - myPos.z;
          const distSq = dx * dx + dz * dz;
          if (distSq < 49 && distSq > 0.01) {
            // Check if other racer is slightly ahead
            const fwdDot =
              dx * curSample.tangent.x + dz * curSample.tangent.z;
            if (fwdDot > -1.0 && fwdDot < 6.5) {
              const otherLat =
                dx * curSample.right.x + dz * curSample.right.z;
              const latDiff = ai.lateral - otherLat;
              if (Math.abs(latDiff) < 2.8) {
                desiredLateral += latDiff >= 0 ? 2.6 : -2.6;
              }
            }
          }
        }

        desiredLateral = THREE.MathUtils.clamp(
          desiredLateral,
          -maxLateral,
          maxLateral
        );
        const prevLateral = ai.lateral;
        ai.lateral = THREE.MathUtils.damp(ai.lateral, desiredLateral, 2.4, dt);

        // Compute steering & drift visuals
        const lateralVel = (ai.lateral - prevLateral) / Math.max(dt, 0.001);
        const nextSample = track.samples[(curSampleIdx + 3) % sampleCount];
        const turnSign =
          curSample.right.dot(nextSample.tangent) >= 0 ? 1 : -1;
        ai.steerAngle = THREE.MathUtils.clamp(
          turnSign * cornerCurvature * 3.8 + lateralVel * 0.08,
          -0.65,
          0.65
        );
        ai.isDrifting =
          stunTimer <= 0 && cornerCurvature > 0.075 && ai.speed > 24;
        ai.wheelSpin += ai.speed * dt * 1.4;

        if (stunTimer > 0) {
          ai.stunSpin += dt * 11.5;
        } else {
          ai.stunSpin = THREE.MathUtils.damp(ai.stunSpin, 0, 8, dt);
        }
      } else if (phase === 'countdown') {
        ai.stunSpin = 0;
        ai.isDrifting = false;
        ai.recoilLatOffset = 0;
        ai.recoilLatVel = 0;
        ai.recoilRoll = 0;
      }
    }

    // Pass 2: Pairwise AI <-> AI solid separation so AI karts never overlap/stack
    if (phase === 'racing') {
      for (let i = 0; i < states.length; i++) {
        for (let j = i + 1; j < states.length; j++) {
          const a = states[i];
          const b = states[j];
          let dtDiff = a.t - b.t;
          if (dtDiff > 0.5) dtDiff -= 1;
          if (dtDiff < -0.5) dtDiff += 1;
          const longDist = dtDiff * track.length;
          if (Math.abs(longDist) > 4.4) continue;

          const latDist = a.lateral - b.lateral;
          if (Math.abs(latDist) > 4.4) continue;

          const minDist =
            (VEHICLE_COLLISION_RADIUS[a.vehicleId] ?? 1.5) +
            (VEHICLE_COLLISION_RADIUS[b.vehicleId] ?? 1.5);
          const distSq = longDist * longDist + latDist * latDist;

          if (distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq);
            const overlap = minDist - dist;
            const nLong = dist > 0.001 ? longDist / dist : 0;
            const nLat =
              dist > 0.001 ? latDist / dist : i % 2 === 0 ? 1 : -1;

            const wA = VEHICLES[a.vehicleId]?.physics.weight ?? 1.0;
            const wB = VEHICLES[b.vehicleId]?.physics.weight ?? 1.0;
            const shareA = wB / (wA + wB);
            const shareB = wA / (wA + wB);

            // Hard positional separation in both lateral & longitudinal track coordinates
            a.lateral = THREE.MathUtils.clamp(
              a.lateral + nLat * overlap * shareA * 1.08,
              -maxLateral,
              maxLateral
            );
            b.lateral = THREE.MathUtils.clamp(
              b.lateral - nLat * overlap * shareB * 1.08,
              -maxLateral,
              maxLateral
            );

            const longPushA = (nLong * overlap * shareA * 0.7) / track.length;
            const longPushB = (nLong * overlap * shareB * 0.7) / track.length;
            a.t = (a.t + longPushA + 1) % 1;
            b.t = (b.t - longPushB + 1) % 1;

            // Elastic speed exchange & subtle recoil roll on AI-AI contact
            if (Math.abs(nLong) > 0.35) {
              const relSpeed = a.speed - b.speed;
              if (relSpeed * nLong < 0) {
                const transfer = Math.abs(relSpeed) * 0.32;
                a.speed = Math.max(5, a.speed + Math.sign(nLong) * transfer * shareA);
                b.speed = Math.max(5, b.speed - Math.sign(nLong) * transfer * shareB);
              }
            }
            a.recoilRoll = THREE.MathUtils.clamp(
              a.recoilRoll + nLat * overlap * 0.14 * shareA,
              -0.3,
              0.3
            );
            b.recoilRoll = THREE.MathUtils.clamp(
              b.recoilRoll - nLat * overlap * 0.14 * shareB,
              -0.3,
              0.3
            );
          }
        }
      }
    }

    // Pass 3: Evaluate final world transforms & publish 60fps telemetry
    for (let i = 0; i < states.length; i++) {
      const ai = states[i];
      const grp = groupRefs.current[i];
      const spinGrp = spinGroupRefs.current[i];

      track.curve.getPointAt(ai.t, _posVec);
      track.curve.getTangentAt(ai.t, _tanVec).normalize();
      _rightVec.crossVectors(_tanVec, _upVec).normalize();

      const totalLat = THREE.MathUtils.clamp(
        ai.lateral + ai.recoilLatOffset * 0.45,
        -maxLateral,
        maxLateral
      );
      _posVec.addScaledVector(_rightVec, totalLat);
      const headingY = Math.atan2(_tanVec.x, _tanVec.z);
      const slopePitch = -Math.asin(THREE.MathUtils.clamp(_tanVec.y, -0.5, 0.5));
      const bankRoll =
        (ai.isDrifting ? -ai.steerAngle * 0.22 : -ai.steerAngle * 0.08) +
        ai.recoilRoll;

      if (grp) {
        grp.position.copy(_posVec);
        grp.rotation.set(slopePitch, headingY, bankRoll);
      }
      if (spinGrp) {
        spinGrp.rotation.y = ai.stunSpin + (ai.isDrifting ? ai.steerAngle * 0.25 : 0);
      }

      const totalProgress = ai.crossedStart
        ? ai.lap - 1 + ai.t
        : ai.t > 0.5
        ? ai.t - 1
        : ai.t;

      // Update 60fps shared telemetry
      liveRaceData.racers[ai.id] = {
        id: ai.id,
        name: ai.name,
        vehicleId: ai.vehicleId,
        isPlayer: false,
        x: _posVec.x,
        y: _posVec.y,
        z: _posVec.z,
        rotationY: headingY,
        speed: ai.speed,
        lap: Math.min(ai.lap, totalLaps),
        trackProgress: ai.t,
        totalProgress,
        position: liveRaceData.racers[ai.id]?.position ?? i + 1,
        finished: ai.finished,
        finishTime: ai.finishTime,
        stunTimer: liveRaceData.aiStuns[ai.id] ?? 0,
        invincibleTimer: 0,
      };
    }

    // Recompute race positions ~6 times per second
    if (phase === 'racing') {
      posSyncTimerRef.current += dt;
      if (posSyncTimerRef.current >= 0.165) {
        posSyncTimerRef.current = 0;
        useGameStore.getState().recomputePositions();
      }
    }

    // Sync discrete VFX props (drift sparks / boost flames) at ~8Hz only if changed
    vfxSyncTimerRef.current += dt;
    if (vfxSyncTimerRef.current >= 0.125) {
      vfxSyncTimerRef.current = 0;
      for (let i = 0; i < states.length; i++) {
        const cur = visualFlags[i];
        const ai = states[i];
        if (
          !cur ||
          cur.isDrifting !== ai.isDrifting ||
          cur.boostActive !== (ai.boostTimer > 0) ||
          Math.abs(cur.steerAngle - ai.steerAngle) > 0.18
        ) {
          anyFlagChanged = true;
          break;
        }
      }
      if (anyFlagChanged) {
        setVisualFlags(
          states.map((ai) => ({
            isDrifting: ai.isDrifting,
            boostActive: ai.boostTimer > 0,
            steerAngle: ai.steerAngle,
          }))
        );
      }
    }
  });

  return (
    <group name="ai-racers">
      {aiConfigs.map((cfg, idx) => {
        const flags = visualFlags[idx] ?? {
          isDrifting: false,
          boostActive: false,
          steerAngle: 0,
        };
        return (
          <group
            key={`${raceId}-${cfg.id}`}
            ref={(el) => {
              groupRefs.current[idx] = el;
            }}
          >
            <group
              ref={(el) => {
                spinGroupRefs.current[idx] = el;
              }}
            >
              <VehicleModel
                vehicleId={cfg.vehicleId}
                steerAngle={flags.steerAngle}
                isDrifting={flags.isDrifting}
                driftLevel={flags.isDrifting ? 1 : 0}
                boostActive={flags.boostActive}
              />
            </group>
          </group>
        );
      })}
    </group>
  );
};
