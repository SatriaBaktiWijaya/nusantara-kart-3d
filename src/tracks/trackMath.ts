import * as THREE from 'three';
import { TRACKS, TrackId } from '../types/game';

export interface TrackSample {
  t: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  curvature: number;
}

export interface BoostPadDef {
  t: number;
  lateralOffset: number; // -1..1 fraction of half-width
}

export interface ItemBoxClusterDef {
  t: number;
  count: number;
}

export interface TrackRuntimeData {
  id: TrackId;
  curve: THREE.CatmullRomCurve3;
  samples: TrackSample[];
  length: number;
  roadWidth: number;
  wallOffset: number; // distance from center to outer guardrail
  boostPads: BoostPadDef[];
  itemClusters: ItemBoxClusterDef[];
  minimapPoints: Array<{ x: number; z: number }>;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

const RAW_TRACK_WAYPOINTS: Record<TrackId, Array<[number, number, number]>> = {
  // Sirkuit Gapura Nusantara: balanced fast urban loop with overpass hill & chicanes
  gapura_kota: [
    [0, 0, 0],
    [0, 0, -55],
    [15, 0.5, -105],
    [60, 2.5, -135],
    [115, 5.5, -125],
    [155, 6.0, -85],
    [160, 3.0, -25],
    [130, 0.5, 25],
    [145, 0, 80],
    [110, 0, 125],
    [55, 0, 120],
    [15, 0, 80],
    [0, 0, 42],
  ],
  // Pantai Dewata Bali: sweeping coastal curves, beach bridge elevation, wide hairpins
  pantai_dewata: [
    [0, 0, 0],
    [0, 0, -65],
    [35, 1.5, -120],
    [105, 4.5, -140],
    [165, 2.0, -105],
    [180, 0.5, -35],
    [140, 0, 15],
    [175, 1.5, 75],
    [145, 3.5, 135],
    [75, 1.5, 145],
    [25, 0, 105],
    [0, 0, 50],
  ],
  // Puncak Kebun Teh: technical mountain climbs, descending S-bends, misty ridges
  puncak_teh: [
    [0, 0, 0],
    [0, 1.5, -55],
    [30, 5.5, -105],
    [85, 10.5, -130],
    [140, 13.0, -100],
    [165, 11.0, -40],
    [125, 7.5, -5],
    [155, 5.0, 55],
    [120, 3.0, 115],
    [60, 1.5, 130],
    [25, 0.5, 85],
    [0, 0, 40],
  ],
};

const TRACK_BOOST_PADS: Record<TrackId, BoostPadDef[]> = {
  gapura_kota: [
    { t: 0.08, lateralOffset: 0 },
    { t: 0.28, lateralOffset: -0.25 },
    { t: 0.52, lateralOffset: 0.25 },
    { t: 0.76, lateralOffset: 0 },
    { t: 0.92, lateralOffset: 0 },
  ],
  pantai_dewata: [
    { t: 0.1, lateralOffset: 0 },
    { t: 0.31, lateralOffset: 0.2 },
    { t: 0.55, lateralOffset: -0.2 },
    { t: 0.78, lateralOffset: 0 },
    { t: 0.93, lateralOffset: 0 },
  ],
  puncak_teh: [
    { t: 0.09, lateralOffset: 0 },
    { t: 0.26, lateralOffset: -0.2 },
    { t: 0.48, lateralOffset: 0.2 },
    { t: 0.71, lateralOffset: 0 },
    { t: 0.9, lateralOffset: 0 },
  ],
};

const TRACK_ITEM_CLUSTERS: Record<TrackId, ItemBoxClusterDef[]> = {
  gapura_kota: [
    { t: 0.16, count: 4 },
    { t: 0.42, count: 4 },
    { t: 0.67, count: 4 },
    { t: 0.86, count: 4 },
  ],
  pantai_dewata: [
    { t: 0.18, count: 4 },
    { t: 0.44, count: 4 },
    { t: 0.68, count: 4 },
    { t: 0.87, count: 4 },
  ],
  puncak_teh: [
    { t: 0.17, count: 4 },
    { t: 0.41, count: 4 },
    { t: 0.65, count: 4 },
    { t: 0.85, count: 4 },
  ],
};

const trackCache = new Map<TrackId, TrackRuntimeData>();

export function getTrackData(trackId: TrackId): TrackRuntimeData {
  const cached = trackCache.get(trackId);
  if (cached) return cached;

  const spec = TRACKS[trackId];
  const controlPts = RAW_TRACK_WAYPOINTS[trackId].map(
    ([x, y, z]) => new THREE.Vector3(x, y, z)
  );
  const curve = new THREE.CatmullRomCurve3(controlPts, true, 'catmullrom', 0.5);
  const length = curve.getLength();

  const SAMPLE_COUNT = 260;
  const samples: TrackSample[] = [];
  const worldUp = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const t = i / SAMPLE_COUNT;
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, worldUp).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
    samples.push({ t, point, tangent, right, up, curvature: 0 });
  }

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const prev = samples[(i - 1 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const next = samples[(i + 1) % SAMPLE_COUNT];
    const dot = THREE.MathUtils.clamp(prev.tangent.dot(next.tangent), -1, 1);
    samples[i].curvature = Math.acos(dot);
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const minimapPoints: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 2) {
    const p = samples[i].point;
    minimapPoints.push({ x: p.x, z: p.z });
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  const data: TrackRuntimeData = {
    id: trackId,
    curve,
    samples,
    length,
    roadWidth: spec.roadWidth,
    wallOffset: spec.roadWidth * 0.5 + 3.4,
    boostPads: TRACK_BOOST_PADS[trackId],
    itemClusters: TRACK_ITEM_CLUSTERS[trackId],
    minimapPoints,
    bounds: { minX, maxX, minZ, maxZ },
  };

  trackCache.set(trackId, data);
  return data;
}

export interface ClosestTrackInfo {
  sampleIndex: number;
  t: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  lateralOffset: number; // signed distance from centerline (+right, -left)
  absLateral: number;
  offRoad: boolean;
  beyondWall: boolean;
}

export function findClosestOnTrack(
  track: TrackRuntimeData,
  x: number,
  z: number,
  hintIndex?: number
): ClosestTrackInfo {
  const { samples, roadWidth, wallOffset } = track;
  const n = samples.length;

  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIndex !== undefined && hintIndex >= 0 && hintIndex < n) {
    // Local search window first
    const window = 18;
    for (let offset = -window; offset <= window; offset++) {
      const idx = (hintIndex + offset + n) % n;
      const p = samples[idx].point;
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }
    // Fallback full scan if far from hint (e.g. respawn or big jump)
    if (bestDistSq > 45 * 45) {
      for (let i = 0; i < n; i++) {
        const p = samples[i].point;
        const dx = x - p.x;
        const dz = z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }
  } else {
    for (let i = 0; i < n; i++) {
      const p = samples[i].point;
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  // Refine interpolation with neighbor sample
  const s = samples[bestIdx];
  const next = samples[(bestIdx + 1) % n];
  const prev = samples[(bestIdx - 1 + n) % n];

  const dx = x - s.point.x;
  const dz = z - s.point.z;
  const along = dx * s.tangent.x + dz * s.tangent.z;

  const segLen = track.length / n;
  let frac = THREE.MathUtils.clamp(along / segLen, -0.5, 0.5);
  let interpPoint: THREE.Vector3;
  let interpT: number;

  if (frac >= 0) {
    interpPoint = s.point.clone().lerp(next.point, frac);
    interpT = (bestIdx + frac) / n;
  } else {
    interpPoint = s.point.clone().lerp(prev.point, -frac);
    interpT = (bestIdx + frac + n) % n / n;
  }

  const relX = x - interpPoint.x;
  const relZ = z - interpPoint.z;
  const lateralOffset = relX * s.right.x + relZ * s.right.z;
  const absLateral = Math.abs(lateralOffset);

  return {
    sampleIndex: bestIdx,
    t: ((interpT % 1) + 1) % 1,
    point: interpPoint,
    tangent: s.tangent,
    right: s.right,
    up: s.up,
    lateralOffset,
    absLateral,
    offRoad: absLateral > roadWidth * 0.5,
    beyondWall: absLateral > wallOffset,
  };
}

/**
 * Get starting grid transform for grid slot 0..5 (0 = pole, 5 = back right).
 */
export function getStartGridTransform(track: TrackRuntimeData, slotIndex: number) {
  const row = Math.floor(slotIndex / 2);
  const col = slotIndex % 2; // 0 left, 1 right
  const backMeters = 6 + row * 7.5;
  const t = ((1 - backMeters / track.length) % 1 + 1) % 1;

  const point = track.curve.getPointAt(t);
  const tangent = track.curve.getTangentAt(t).normalize();
  const right = new THREE.Vector3()
    .crossVectors(tangent, new THREE.Vector3(0, 1, 0))
    .normalize();

  const lateral = (col === 0 ? -1 : 1) * 3.1;
  const pos = point.clone().addScaledVector(right, lateral);
  const rotationY = Math.atan2(tangent.x, tangent.z);

  return { position: pos, rotationY, t };
}
