import * as THREE from 'three';
import { TRACKS, TrackId } from '../types/game';

export interface TrackSample {
  t: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  curvature: number;
  signedCurvature: number;
  bankAngle: number; // radians: positive leans right edge up (left turn bank)
}

export interface BoostPadDef {
  t: number;
  lateralOffset: number; // -1..1 fraction of half-width
}

export interface ItemBoxClusterDef {
  t: number;
  count: number;
}

export interface RampDef {
  id: string;
  t: number;
  lateralOffset: number; // -1..1 fraction of half-width
  width: number;
  length: number;
  launchSpeed: number;
}

export interface TrackObstacleDef {
  id: string;
  type: 'polisi_tidur' | 'cone_barikade' | 'lumpur';
  t: number;
  lateralOffset: number; // -1..1 fraction of half-width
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
  ramps: RampDef[];
  obstacles: TrackObstacleDef[];
  minimapPoints: Array<{ x: number; z: number }>;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

// Upgraded dramatic circuit layouts with sweeping S-curves, hairpins, climbs & fast straights
const RAW_TRACK_WAYPOINTS: Record<TrackId, Array<[number, number, number]>> = {
  // Sirkuit Gapura Nusantara: fast start straight, overpass climb, downtown S-chicane, hairpin, stadium finish
  gapura_kota: [
    [0, 0, 0],
    [0, 0, -60],
    [18, 1.5, -118],
    [72, 6.0, -148],
    [135, 8.5, -125],
    [172, 5.5, -75],
    [138, 2.0, -22],
    [178, 3.0, 32],
    [168, 1.0, 96],
    [118, 0, 138],
    [66, 0.5, 102],
    [32, 0, 128],
    [4, 0, 88],
    [0, 0, 44],
  ],
  // Pantai Dewata Bali: sweeping coastal cliffs, bridge jump crest, lagoon S-bends, beach hairpin
  pantai_dewata: [
    [0, 0, 0],
    [0, 0, -68],
    [38, 2.5, -128],
    [112, 7.5, -152],
    [178, 4.0, -112],
    [192, 1.0, -40],
    [142, 0.5, 10],
    [188, 2.5, 72],
    [162, 5.0, 140],
    [88, 2.5, 158],
    [48, 0.5, 118],
    [12, 0, 102],
    [0, 0, 52],
  ],
  // Puncak Kebun Teh: dramatic mountain ascent, switchback hairpins, misty ridge drop, fast downhill sweep
  puncak_teh: [
    [0, 0, 0],
    [0, 2.0, -58],
    [34, 7.5, -112],
    [95, 13.5, -138],
    [152, 16.0, -98],
    [175, 13.0, -34],
    [122, 9.5, -4],
    [168, 6.5, 58],
    [132, 4.0, 125],
    [72, 2.0, 142],
    [38, 1.0, 100],
    [10, 0.2, 74],
    [0, 0, 38],
  ],
};

const TRACK_BOOST_PADS: Record<TrackId, BoostPadDef[]> = {
  gapura_kota: [
    { t: 0.08, lateralOffset: 0 },
    { t: 0.27, lateralOffset: -0.25 },
    { t: 0.51, lateralOffset: 0.22 },
    { t: 0.74, lateralOffset: 0 },
    { t: 0.91, lateralOffset: 0 },
  ],
  pantai_dewata: [
    { t: 0.09, lateralOffset: 0 },
    { t: 0.30, lateralOffset: 0.2 },
    { t: 0.54, lateralOffset: -0.2 },
    { t: 0.77, lateralOffset: 0 },
    { t: 0.92, lateralOffset: 0 },
  ],
  puncak_teh: [
    { t: 0.08, lateralOffset: 0 },
    { t: 0.25, lateralOffset: -0.2 },
    { t: 0.47, lateralOffset: 0.2 },
    { t: 0.70, lateralOffset: 0 },
    { t: 0.90, lateralOffset: 0 },
  ],
};

const TRACK_ITEM_CLUSTERS: Record<TrackId, ItemBoxClusterDef[]> = {
  gapura_kota: [
    { t: 0.15, count: 4 },
    { t: 0.40, count: 4 },
    { t: 0.65, count: 4 },
    { t: 0.85, count: 4 },
  ],
  pantai_dewata: [
    { t: 0.17, count: 4 },
    { t: 0.43, count: 4 },
    { t: 0.67, count: 4 },
    { t: 0.86, count: 4 },
  ],
  puncak_teh: [
    { t: 0.16, count: 4 },
    { t: 0.40, count: 4 },
    { t: 0.64, count: 4 },
    { t: 0.84, count: 4 },
  ],
};

const TRACK_RAMPS: Record<TrackId, RampDef[]> = {
  gapura_kota: [
    { id: 'gk_ramp_1', t: 0.21, lateralOffset: 0, width: 5.2, length: 6.5, launchSpeed: 10.5 },
    { id: 'gk_ramp_2', t: 0.60, lateralOffset: -0.28, width: 4.8, length: 6.0, launchSpeed: 9.8 },
  ],
  pantai_dewata: [
    { id: 'pd_ramp_1', t: 0.23, lateralOffset: 0.15, width: 5.4, length: 6.8, launchSpeed: 11.2 },
    { id: 'pd_ramp_2', t: 0.62, lateralOffset: 0, width: 5.2, length: 6.2, launchSpeed: 10.2 },
  ],
  puncak_teh: [
    { id: 'pt_ramp_1', t: 0.34, lateralOffset: 0, width: 5.0, length: 6.4, launchSpeed: 10.8 },
    { id: 'pt_ramp_2', t: 0.78, lateralOffset: -0.2, width: 4.8, length: 6.0, launchSpeed: 9.6 },
  ],
};

const TRACK_OBSTACLES: Record<TrackId, TrackObstacleDef[]> = {
  gapura_kota: [
    { id: 'gk_bump_1', type: 'polisi_tidur', t: 0.11, lateralOffset: 0 },
    { id: 'gk_cone_1', type: 'cone_barikade', t: 0.33, lateralOffset: 0.42 },
    { id: 'gk_cone_2', type: 'cone_barikade', t: 0.335, lateralOffset: 0.22 },
    { id: 'gk_mud_1', type: 'lumpur', t: 0.46, lateralOffset: -0.45 },
    { id: 'gk_bump_2', type: 'polisi_tidur', t: 0.70, lateralOffset: 0 },
    { id: 'gk_cone_3', type: 'cone_barikade', t: 0.81, lateralOffset: -0.35 },
    { id: 'gk_cone_4', type: 'cone_barikade', t: 0.815, lateralOffset: -0.15 },
  ],
  pantai_dewata: [
    { id: 'pd_bump_1', type: 'polisi_tidur', t: 0.13, lateralOffset: 0 },
    { id: 'pd_mud_1', type: 'lumpur', t: 0.36, lateralOffset: 0.45 },
    { id: 'pd_cone_1', type: 'cone_barikade', t: 0.49, lateralOffset: -0.38 },
    { id: 'pd_cone_2', type: 'cone_barikade', t: 0.495, lateralOffset: -0.18 },
    { id: 'pd_mud_2', type: 'lumpur', t: 0.72, lateralOffset: -0.42 },
    { id: 'pd_bump_2', type: 'polisi_tidur', t: 0.84, lateralOffset: 0 },
  ],
  puncak_teh: [
    { id: 'pt_bump_1', type: 'polisi_tidur', t: 0.12, lateralOffset: 0 },
    { id: 'pt_mud_1', type: 'lumpur', t: 0.29, lateralOffset: 0.42 },
    { id: 'pt_cone_1', type: 'cone_barikade', t: 0.52, lateralOffset: 0.36 },
    { id: 'pt_cone_2', type: 'cone_barikade', t: 0.525, lateralOffset: 0.16 },
    { id: 'pt_mud_2', type: 'lumpur', t: 0.60, lateralOffset: -0.44 },
    { id: 'pt_bump_2', type: 'polisi_tidur', t: 0.75, lateralOffset: 0 },
    { id: 'pt_cone_3', type: 'cone_barikade', t: 0.88, lateralOffset: -0.35 },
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

  const SAMPLE_COUNT = 280;
  const worldUp = new THREE.Vector3(0, 1, 0);

  // First pass: raw points & tangents
  const rawPoints: THREE.Vector3[] = [];
  const rawTangents: THREE.Vector3[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const t = i / SAMPLE_COUNT;
    rawPoints.push(curve.getPointAt(t));
    rawTangents.push(curve.getTangentAt(t).normalize());
  }

  // Second pass: signed horizontal curvature for cambered Mario Kart 8-style banking
  const rawBank: number[] = new Array(SAMPLE_COUNT).fill(0);
  const rawCurv: number[] = new Array(SAMPLE_COUNT).fill(0);
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const prev = rawTangents[(i - 2 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const next = rawTangents[(i + 2) % SAMPLE_COUNT];
    const dot = THREE.MathUtils.clamp(prev.dot(next), -1, 1);
    const angle = Math.acos(dot);
    // Horizontal cross product Y sign tells us left vs right turn
    const crossY = prev.z * next.x - prev.x * next.z;
    const signed = Math.sign(crossY) * angle;
    rawCurv[i] = angle;
    // Keep start/finish straight (near t=0) flat so planar reflections & start grid stay level
    const t = i / SAMPLE_COUNT;
    const distFromStart = Math.min(t, 1 - t);
    const startFlatten = THREE.MathUtils.smoothstep(distFromStart, 0.04, 0.11);
    rawBank[i] = THREE.MathUtils.clamp(signed * 1.45, -0.22, 0.22) * startFlatten;
  }

  // Smooth banking across 9-sample window for silky transitions
  const smoothedBank: number[] = new Array(SAMPLE_COUNT).fill(0);
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    let sum = 0;
    for (let k = -4; k <= 4; k++) {
      sum += rawBank[(i + k + SAMPLE_COUNT) % SAMPLE_COUNT];
    }
    smoothedBank[i] = sum / 9;
  }

  const samples: TrackSample[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const t = i / SAMPLE_COUNT;
    const point = rawPoints[i];
    const tangent = rawTangents[i];
    const baseRight = new THREE.Vector3().crossVectors(tangent, worldUp).normalize();
    const baseUp = new THREE.Vector3().crossVectors(baseRight, tangent).normalize();

    const bankAngle = smoothedBank[i];
    const qBank = new THREE.Quaternion().setFromAxisAngle(tangent, bankAngle);
    const right = baseRight.clone().applyQuaternion(qBank).normalize();
    const up = baseUp.clone().applyQuaternion(qBank).normalize();

    samples.push({
      t,
      point,
      tangent,
      right,
      up,
      curvature: rawCurv[i],
      signedCurvature: rawBank[i],
      bankAngle,
    });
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
    ramps: TRACK_RAMPS[trackId],
    obstacles: TRACK_OBSTACLES[trackId],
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
  bankAngle: number;
  lateralOffset: number; // signed distance from centerline (+right, -left)
  absLateral: number;
  surfaceY: number;      // exact elevation including track banking tilt!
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
    const window = 20;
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

  const s = samples[bestIdx];
  const next = samples[(bestIdx + 1) % n];
  const prev = samples[(bestIdx - 1 + n) % n];

  const dx = x - s.point.x;
  const dz = z - s.point.z;
  const along = dx * s.tangent.x + dz * s.tangent.z;

  const segLen = track.length / n;
  const frac = THREE.MathUtils.clamp(along / segLen, -0.5, 0.5);
  let interpPoint: THREE.Vector3;
  let interpTangent: THREE.Vector3;
  let interpRight: THREE.Vector3;
  let interpUp: THREE.Vector3;
  let interpT: number;
  let interpBank: number;

  if (frac >= 0) {
    interpPoint = s.point.clone().lerp(next.point, frac);
    interpTangent = s.tangent.clone().lerp(next.tangent, frac).normalize();
    interpRight = s.right.clone().lerp(next.right, frac).normalize();
    interpUp = s.up.clone().lerp(next.up, frac).normalize();
    interpT = (bestIdx + frac) / n;
    interpBank = THREE.MathUtils.lerp(s.bankAngle, next.bankAngle, frac);
  } else {
    const a = -frac;
    interpPoint = s.point.clone().lerp(prev.point, a);
    interpTangent = s.tangent.clone().lerp(prev.tangent, a).normalize();
    interpRight = s.right.clone().lerp(prev.right, a).normalize();
    interpUp = s.up.clone().lerp(prev.up, a).normalize();
    interpT = ((bestIdx + frac + n) % n) / n;
    interpBank = THREE.MathUtils.lerp(s.bankAngle, prev.bankAngle, a);
  }

  const relX = x - interpPoint.x;
  const relZ = z - interpPoint.z;
  const lateralOffset = relX * interpRight.x + relZ * interpRight.z;
  const absLateral = Math.abs(lateralOffset);
  // Smooth continuous Y on banked road surface (zero segment-boundary step snaps!)
  const surfaceY = interpPoint.y + lateralOffset * interpRight.y;

  return {
    sampleIndex: bestIdx,
    t: ((interpT % 1) + 1) % 1,
    point: interpPoint,
    tangent: interpTangent,
    right: interpRight,
    up: interpUp,
    bankAngle: interpBank,
    lateralOffset,
    absLateral,
    surfaceY,
    offRoad: absLateral > roadWidth * 0.5,
    beyondWall: absLateral > wallOffset,
  };
}

/**
 * Get starting grid transform for grid slot 0..5 (0 = pole, 5 = back right).
 */
export function getStartGridTransform(track: TrackRuntimeData, slotIndex: number) {
  const row = Math.floor(slotIndex / 2);
  const col = slotIndex % 2;
  const backMeters = 6 + row * 7.5;
  const t = (((1 - backMeters / track.length) % 1) + 1) % 1;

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
