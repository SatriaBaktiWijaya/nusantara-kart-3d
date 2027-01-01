import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveRaceData, useGameStore } from '../store/gameStore';
import { findClosestOnTrack, getTrackData } from '../tracks/trackMath';
import {
  ActiveProjectile,
  DroppedHazard,
  POWER_UPS,
  PowerUpType,
  ShockwaveEffect,
  TrackId,
} from '../types/game';
import { audioEngine } from './AudioEngine';

interface ItemBoxInstance {
  id: string;
  x: number;
  y: number;
  z: number;
  phaseOffset: number;
}

const BOX_RESPAWN_SECONDS = 6.0;
const ROULETTE_DURATION = 1.1;
const TELOLET_RADIUS = 18.0;
const PROJECTILE_SPEED = 74.0;

function pickWeightedPowerUp(position: number): PowerUpType {
  // Position 1..6: front-runners get defensive/tactical items, back-markers get stronger comeback items
  let weights: Array<[PowerUpType, number]>;
  if (position <= 2) {
    weights = [
      ['pisang_goreng', 34],
      ['kopi_tubruk', 30],
      ['klakson_telolet', 20],
      ['petasan_banting', 12],
      ['jamu_super', 4],
    ];
  } else if (position <= 4) {
    weights = [
      ['kopi_tubruk', 26],
      ['petasan_banting', 26],
      ['klakson_telolet', 22],
      ['pisang_goreng', 14],
      ['jamu_super', 12],
    ];
  } else {
    weights = [
      ['jamu_super', 32],
      ['petasan_banting', 28],
      ['kopi_tubruk', 25],
      ['klakson_telolet', 15],
      ['pisang_goreng', 0],
    ];
  }

  const total = weights.reduce((acc, [, w]) => acc + w, 0);
  let r = Math.random() * total;
  for (const [type, w] of weights) {
    r -= w;
    if (r <= 0) return type;
  }
  return 'kopi_tubruk';
}

const BananaHazardMesh: React.FC<{ hazard: DroppedHazard }> = ({ hazard }) => {
  const ref = useRef<THREE.Group>(null);
  useFrame((state, dt) => {
    if (!ref.current) return;
    ref.current.rotation.y += dt * 2.2;
    ref.current.position.y =
      hazard.y + 0.35 + Math.sin(state.clock.elapsedTime * 4 + hazard.x) * 0.08;
  });

  return (
    <group ref={ref} position={[hazard.x, hazard.y + 0.35, hazard.z]}>
      {/* Central peel hub */}
      <mesh castShadow>
        <coneGeometry args={[0.32, 0.55, 6]} />
        <meshStandardMaterial
          color="#facc15"
          emissive="#ca8a04"
          emissiveIntensity={0.45}
          roughness={0.35}
        />
      </mesh>
      {/* Three splayed banana peel petals */}
      {[0, 1, 2].map((idx) => {
        const angle = (idx * Math.PI * 2) / 3;
        return (
          <group key={idx} rotation={[0, angle, 0]}>
            <mesh position={[0.38, -0.14, 0]} rotation={[0, 0, -0.95]} castShadow>
              <capsuleGeometry args={[0.13, 0.55, 4, 8]} />
              <meshStandardMaterial
                color="#fde047"
                emissive="#eab308"
                emissiveIntensity={0.35}
                roughness={0.3}
              />
            </mesh>
          </group>
        );
      })}
      {/* Dark brown tip */}
      <mesh position={[0, 0.32, 0]}>
        <sphereGeometry args={[0.09, 8, 8]} />
        <meshStandardMaterial color="#713f12" roughness={0.7} />
      </mesh>
    </group>
  );
};

const ShockwaveRingMesh: React.FC<{ shockwave: ShockwaveEffect }> = ({
  shockwave,
}) => {
  const ringRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);

  useFrame(() => {
    const elapsed = (Date.now() - shockwave.createdAt) / 900;
    const progress = THREE.MathUtils.clamp(elapsed, 0, 1);
    const radius = 1.2 + progress * (TELOLET_RADIUS - 1.2);
    if (ringRef.current) {
      ringRef.current.scale.set(radius, radius, 1 + progress * 2.5);
    }
    if (matRef.current) {
      matRef.current.opacity = Math.max(0, (1 - progress) * 0.85);
    }
  });

  return (
    <mesh
      ref={ringRef}
      position={[shockwave.x, shockwave.y + 0.75, shockwave.z]}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <torusGeometry args={[1, 0.14, 12, 40]} />
      <meshBasicMaterial
        ref={matRef}
        color="#22d3ee"
        transparent
        opacity={0.85}
        toneMapped={false}
      />
    </mesh>
  );
};

const FirecrackerProjectileMesh: React.FC<{
  projectile: ActiveProjectile;
  registerRef: (id: string, group: THREE.Group | null) => void;
}> = ({ projectile, registerRef }) => {
  return (
    <group
      ref={(el) => registerRef(projectile.id, el)}
      position={[projectile.x, projectile.y, projectile.z]}
    >
      {/* Red petasan body */}
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.28, 0.28, 1.15, 12]} />
        <meshStandardMaterial
          color="#ef4444"
          emissive="#dc2626"
          emissiveIntensity={0.85}
          roughness={0.25}
        />
      </mesh>
      {/* Gold decorative bands */}
      <mesh position={[0, 0, 0.28]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.31, 0.31, 0.14, 12]} />
        <meshStandardMaterial
          color="#fbbf24"
          emissive="#f59e0b"
          emissiveIntensity={0.7}
          metalness={0.6}
          roughness={0.25}
        />
      </mesh>
      <mesh position={[0, 0, -0.28]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.31, 0.31, 0.14, 12]} />
        <meshStandardMaterial
          color="#fbbf24"
          emissive="#f59e0b"
          emissiveIntensity={0.7}
          metalness={0.6}
          roughness={0.25}
        />
      </mesh>
      {/* Glowing spark tail */}
      <mesh position={[0, 0, -0.75]}>
        <sphereGeometry args={[0.24, 10, 10]} />
        <meshBasicMaterial color="#fef08a" toneMapped={false} />
      </mesh>
    </group>
  );
};

export const ItemsSystem: React.FC<{ trackId: TrackId }> = ({ trackId }) => {
  const raceId = useGameStore((s) => s.raceId);
  const hazards = useGameStore((s) => s.hazards);
  const projectiles = useGameStore((s) => s.projectiles);
  const shockwaves = useGameStore((s) => s.shockwaves);

  const track = useMemo(() => getTrackData(trackId), [trackId]);

  // Deterministically generate all Kotak Misteri positions across track.itemClusters
  const itemBoxes = useMemo<ItemBoxInstance[]>(() => {
    const boxes: ItemBoxInstance[] = [];
    const halfWidth = track.roadWidth * 0.5;
    const up = new THREE.Vector3(0, 1, 0);

    track.itemClusters.forEach((cluster, cIdx) => {
      const center = track.curve.getPointAt(cluster.t);
      const tangent = track.curve.getTangentAt(cluster.t).normalize();
      const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
      const count = Math.max(1, cluster.count);
      const spreadHalf = halfWidth * 0.68;

      for (let i = 0; i < count; i++) {
        const frac = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
        const pos = center.clone().addScaledVector(right, frac * spreadHalf);
        boxes.push({
          id: `box_${cIdx}_${i}`,
          x: pos.x,
          y: pos.y + 1.2,
          z: pos.z,
          phaseOffset: cIdx * 1.1 + i * 0.65,
        });
      }
    });

    return boxes;
  }, [track]);

  const boxGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const boxRespawnTimers = useRef<number[]>([]);
  const rouletteTimerRef = useRef<number>(0);

  // Live 60fps projectile simulation mirror & mesh refs
  const projectileSimRef = useRef<Map<string, ActiveProjectile>>(new Map());
  const projectileMeshRefs = useRef<Map<string, THREE.Group | null>>(new Map());

  // Reset item box respawns & roulette on new race
  useEffect(() => {
    boxRespawnTimers.current = itemBoxes.map(() => 0);
    rouletteTimerRef.current = 0;
    projectileSimRef.current.clear();
  }, [itemBoxes, raceId]);

  // Keep projectileSimRef synced when new projectiles are spawned in store
  useEffect(() => {
    const simMap = projectileSimRef.current;
    const storeIds = new Set(projectiles.map((p) => p.id));

    for (const p of projectiles) {
      if (!simMap.has(p.id)) {
        simMap.set(p.id, { ...p });
      }
    }
    for (const id of simMap.keys()) {
      if (!storeIds.has(id)) {
        simMap.delete(id);
      }
    }
  }, [projectiles]);

  const registerProjectileRef = (id: string, group: THREE.Group | null) => {
    if (group) {
      projectileMeshRefs.current.set(id, group);
    } else {
      projectileMeshRefs.current.delete(id);
    }
  };

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const store = useGameStore.getState();
    const { phase, hud } = store;
    const elapsed = state.clock.elapsedTime;
    const nowMs = Date.now();

    // 1. Animate & check Kotak Misteri item boxes
    const pPos = liveRaceData.playerPos;
    const allRacers = Object.values(liveRaceData.racers);

    for (let i = 0; i < itemBoxes.length; i++) {
      const box = itemBoxes[i];
      const grp = boxGroupRefs.current[i];
      let timer = boxRespawnTimers.current[i] ?? 0;

      if (timer > 0) {
        if (phase === 'racing') {
          timer = Math.max(0, timer - dt);
          boxRespawnTimers.current[i] = timer;
        }
        if (grp) {
          grp.visible = false;
        }
        continue;
      }

      if (grp) {
        grp.visible = true;
        grp.position.y = box.y + Math.sin(elapsed * 3.1 + box.phaseOffset) * 0.28;
        grp.rotation.y = elapsed * 1.9 + box.phaseOffset;
        grp.rotation.x = Math.sin(elapsed * 2.1 + box.phaseOffset) * 0.22;
      }

      if (phase !== 'racing') continue;

      // Player pickup check
      const pdx = pPos.x - box.x;
      const pdz = pPos.z - box.z;
      if (pdx * pdx + pdz * pdz < 2.45 * 2.45) {
        boxRespawnTimers.current[i] = BOX_RESPAWN_SECONDS;
        if (grp) grp.visible = false;

        if (!hud.heldItem && !hud.itemRouletteActive && rouletteTimerRef.current <= 0) {
          audioEngine.playItemPickup();
          store.setItemRoulette(true);
          rouletteTimerRef.current = ROULETTE_DURATION;
        }
        continue;
      }

      // AI pickup check (consumes box for 6s so track feels alive)
      for (let r = 0; r < allRacers.length; r++) {
        const racer = allRacers[r];
        if (racer.isPlayer) continue;
        const rdx = racer.x - box.x;
        const rdz = racer.z - box.z;
        if (rdx * rdx + rdz * rdz < 2.2 * 2.2) {
          boxRespawnTimers.current[i] = BOX_RESPAWN_SECONDS;
          if (grp) grp.visible = false;
          break;
        }
      }
    }

    if (phase !== 'racing') return;

    // 2. Tick item roulette timer
    if (rouletteTimerRef.current > 0) {
      rouletteTimerRef.current -= dt;
      if (rouletteTimerRef.current <= 0) {
        rouletteTimerRef.current = 0;
        const chosen = pickWeightedPowerUp(store.hud.position);
        const info = POWER_UPS[chosen];
        store.setHeldItem(chosen);
        store.showNotification(`${info.icon} ${info.name}!`, info.color);
      }
    }

    // 3. Handle player item activation request
    if (liveRaceData.useItemRequested) {
      liveRaceData.useItemRequested = false;
      const held = store.hud.heldItem;
      if (held && !store.hud.itemRouletteActive) {
        store.setHeldItem(null);
        const rotY = liveRaceData.playerRotY;
        const fwdX = Math.sin(rotY);
        const fwdZ = Math.cos(rotY);

        switch (held) {
          case 'kopi_tubruk': {
            liveRaceData.pendingBoost = Math.max(liveRaceData.pendingBoost, 2.6);
            audioEngine.playBoost();
            store.showNotification('☕ KOPI TUBRUK TURBO!', '#f59e0b');
            break;
          }
          case 'pisang_goreng': {
            const dropX = pPos.x - fwdX * 3.4;
            const dropZ = pPos.z - fwdZ * 3.4;
            const closest = findClosestOnTrack(track, dropX, dropZ);
            store.addHazard({
              id: `haz_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
              type: 'pisang_goreng',
              x: dropX,
              y: closest.point.y,
              z: dropZ,
              ownerId: 'player',
              createdAt: nowMs,
            });
            store.showNotification('🍌 Kulit Pisang Dijatuhkan!', '#eab308');
            break;
          }
          case 'klakson_telolet': {
            audioEngine.playTelolet();
            store.addShockwave({
              id: `sw_${nowMs}`,
              x: pPos.x,
              y: pPos.y,
              z: pPos.z,
              createdAt: nowMs,
            });

            // Stun all AI within 18 units
            let hitCount = 0;
            for (const racer of allRacers) {
              if (racer.isPlayer) continue;
              const dx = racer.x - pPos.x;
              const dz = racer.z - pPos.z;
              if (dx * dx + dz * dz <= TELOLET_RADIUS * TELOLET_RADIUS) {
                liveRaceData.aiStuns[racer.id] = 2.2;
                hitCount++;
              }
            }

            // Clear nearby hazards within 18 units
            for (const h of store.hazards) {
              const dx = h.x - pPos.x;
              const dz = h.z - pPos.z;
              if (dx * dx + dz * dz <= TELOLET_RADIUS * TELOLET_RADIUS) {
                store.removeHazard(h.id);
              }
            }

            store.showNotification(
              hitCount > 0
                ? `📯 TELOLET BASURI! ${hitCount} lawan terpental!`
                : '📯 TELOLET BASURI! OM TELOLET OM!',
              '#06b6d4'
            );
            break;
          }
          case 'petasan_banting': {
            const startX = pPos.x + fwdX * 3.0;
            const startZ = pPos.z + fwdZ * 3.0;
            store.addProjectile({
              id: `proj_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
              type: 'petasan_banting',
              x: startX,
              y: pPos.y + 0.9,
              z: startZ,
              vx: fwdX * PROJECTILE_SPEED,
              vy: 0,
              vz: fwdZ * PROJECTILE_SPEED,
              ownerId: 'player',
              life: 4.5,
            });
            audioEngine.playBoost();
            store.showNotification('🧨 PETASAN BANTING MELUNCUR!', '#ef4444');
            break;
          }
          case 'jamu_super': {
            liveRaceData.pendingInvincible = Math.max(
              liveRaceData.pendingInvincible,
              6.0
            );
            liveRaceData.pendingBoost = Math.max(liveRaceData.pendingBoost, 3.5);
            audioEngine.playBoost();
            store.showNotification('🧪 JAMU KUAT SUPER! Kebal & Ngebut!', '#a855f7');
            break;
          }
        }
      }
    }

    // 4. Hazard collision detection
    if (store.hazards.length > 0) {
      for (const h of store.hazards) {
        const ageMs = nowMs - h.createdAt;
        let triggered = false;

        for (const racer of allRacers) {
          if (racer.id === h.ownerId && ageMs < 850) continue;
          const dx = racer.x - h.x;
          const dz = racer.z - h.z;
          if (dx * dx + dz * dz < 2.25 * 2.25) {
            if (racer.isPlayer) {
              if (store.hud.invincibleTimer <= 0) {
                liveRaceData.pendingStun = Math.max(liveRaceData.pendingStun, 1.6);
                audioEngine.playExplosion();
                store.showNotification('🍌 Terpeleset Kulit Pisang!', '#eab308');
              }
            } else {
              liveRaceData.aiStuns[racer.id] = 1.9;
              audioEngine.playExplosion();
            }
            store.removeHazard(h.id);
            triggered = true;
            break;
          }
        }
        if (triggered) break;
      }
    }

    // 5. Update active projectiles (homing firecrackers)
    if (projectileSimRef.current.size > 0) {
      let needsStoreSync = false;
      const survivors: ActiveProjectile[] = [];

      for (const proj of projectileSimRef.current.values()) {
        proj.life -= dt;
        if (proj.life <= 0) {
          needsStoreSync = true;
          continue;
        }

        // Current horizontal direction
        const curSpeed = Math.hypot(proj.vx, proj.vz) || PROJECTILE_SPEED;
        let dirX = proj.vx / curSpeed;
        let dirZ = proj.vz / curSpeed;

        // Find closest non-owner racer ahead for gentle homing
        let bestTarget: { x: number; z: number; distSq: number } | null = null;
        for (const racer of allRacers) {
          if (racer.id === proj.ownerId) continue;
          const dx = racer.x - proj.x;
          const dz = racer.z - proj.z;
          const distSq = dx * dx + dz * dz;
          if (distSq > 48 * 48 || distSq < 0.01) continue;
          const dist = Math.sqrt(distSq);
          const forwardDot = (dx / dist) * dirX + (dz / dist) * dirZ;
          if (forwardDot > -0.15) {
            if (!bestTarget || distSq < bestTarget.distSq) {
              bestTarget = { x: racer.x, z: racer.z, distSq };
            }
          }
        }

        const closest = findClosestOnTrack(track, proj.x, proj.z);
        if (bestTarget) {
          const tx = bestTarget.x - proj.x;
          const tz = bestTarget.z - proj.z;
          const len = Math.hypot(tx, tz) || 1;
          const steer = Math.min(1, dt * 6.5);
          dirX = THREE.MathUtils.lerp(dirX, tx / len, steer);
          dirZ = THREE.MathUtils.lerp(dirZ, tz / len, steer);
        } else {
          // Gently follow track curve so firecracker stays on the road
          const steer = Math.min(1, dt * 3.5);
          dirX = THREE.MathUtils.lerp(dirX, closest.tangent.x, steer);
          dirZ = THREE.MathUtils.lerp(dirZ, closest.tangent.z, steer);
        }

        const normLen = Math.hypot(dirX, dirZ) || 1;
        dirX /= normLen;
        dirZ /= normLen;

        proj.vx = dirX * PROJECTILE_SPEED;
        proj.vz = dirZ * PROJECTILE_SPEED;
        proj.x += proj.vx * dt;
        proj.z += proj.vz * dt;
        proj.y = closest.point.y + 0.9;

        // Update 3D mesh at 60fps
        const mesh = projectileMeshRefs.current.get(proj.id);
        if (mesh) {
          mesh.position.set(proj.x, proj.y, proj.z);
          mesh.rotation.set(0, Math.atan2(dirX, dirZ), elapsed * 10);
        }

        // Check collision with any non-owner racer
        let hit = false;
        for (const racer of allRacers) {
          if (racer.id === proj.ownerId) continue;
          const dx = racer.x - proj.x;
          const dz = racer.z - proj.z;
          if (dx * dx + dz * dz < 2.55 * 2.55) {
            if (racer.isPlayer) {
              if (store.hud.invincibleTimer <= 0) {
                liveRaceData.pendingStun = Math.max(liveRaceData.pendingStun, 1.8);
              }
            } else {
              liveRaceData.aiStuns[racer.id] = 2.4;
              store.showNotification(`💥 ${racer.name} kena Petasan!`, '#ef4444');
            }
            audioEngine.playExplosion();
            store.addShockwave({
              id: `exp_${nowMs}_${Math.random().toString(36).slice(2, 5)}`,
              x: proj.x,
              y: proj.y - 0.5,
              z: proj.z,
              createdAt: nowMs,
            });
            hit = true;
            needsStoreSync = true;
            break;
          }
        }

        if (!hit) {
          survivors.push(proj);
        }
      }

      if (needsStoreSync) {
        const nextMap = new Map<string, ActiveProjectile>();
        for (const p of survivors) nextMap.set(p.id, p);
        projectileSimRef.current = nextMap;
        store.updateProjectiles(survivors.map((p) => ({ ...p })));
      }
    }

    // 6. Cleanup expired shockwaves
    if (store.shockwaves.length > 0) {
      store.cleanupShockwaves(nowMs);
    }
  });

  return (
    <group name="items-system">
      {/* Floating spinning Kotak Misteri item boxes */}
      {itemBoxes.map((box, idx) => (
        <group
          key={box.id}
          ref={(el) => {
            boxGroupRefs.current[idx] = el;
          }}
          position={[box.x, box.y, box.z]}
        >
          {/* Outer translucent iridescent cube */}
          <mesh castShadow>
            <boxGeometry args={[1.35, 1.35, 1.35]} />
            <meshStandardMaterial
              color="#fbbf24"
              emissive="#f59e0b"
              emissiveIntensity={0.65}
              metalness={0.35}
              roughness={0.18}
              transparent
              opacity={0.86}
            />
          </mesh>
          {/* Inner glowing cyan core */}
          <mesh rotation={[Math.PI / 4, Math.PI / 4, 0]}>
            <octahedronGeometry args={[0.58, 0]} />
            <meshBasicMaterial color="#38bdf8" toneMapped={false} />
          </mesh>
          {/* Glowing accent frame ring */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.98, 0.06, 8, 24]} />
            <meshBasicMaterial color="#fef08a" toneMapped={false} />
          </mesh>
        </group>
      ))}

      {/* Dropped Pisang Goreng hazards */}
      {hazards.map((h) => (
        <BananaHazardMesh key={h.id} hazard={h} />
      ))}

      {/* Active Petasan Banting projectiles */}
      {projectiles.map((p) => (
        <FirecrackerProjectileMesh
          key={p.id}
          projectile={p}
          registerRef={registerProjectileRef}
        />
      ))}

      {/* Expanding Klakson Telolet / explosion shockwaves */}
      {shockwaves.map((sw) => (
        <ShockwaveRingMesh key={sw.id} shockwave={sw} />
      ))}
    </group>
  );
};
